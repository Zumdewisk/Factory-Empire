import { drawEquipment, newWorkshops } from './industrial';
import { drawCargo } from './cargo';
import { sampleMotion, sparks } from './visualMotion';
import { detail, groundCover, noise, oreCluster, palette } from './artDirection';
import { BUILDINGS } from '../data/buildings';
import { EXPANSION_MINERALS, EXPANSION_REGION_MAP } from '../data/expansions';
import { ITEMS } from '../data/items';
import {
  BuildingInstance,
  CameraState,
  CourierEntity,
  Direction,
  GameState,
  GraphicsQuality,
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
import { getBeltForwardTarget, getBeltTopology, getBridgeRampDirection, getUndergroundRampDirection } from './logistics';
import {
  computePlatformElevation,
  getEffectiveTileElevation,
  getRotatedFootprint,
  getTile,
  getWaterWheelTiles,
  validatePlacement,
} from './placement';
import {
  findConnectedSalesTunnel,
  findConnectedStationForTunnel,
  getSalesTunnelTrackTiles,
  getStationTrackTiles,
  getStationTrain,
  getTrainCargoTotal,
  getTunnelDoorDirection,
} from './railway';
import { getLayoutCache, getRenderEffectsConfig, setRenderEffectsConfig } from './stateCache';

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
    if (t) estElev = getEffectiveTileElevation(state, gx, gy);
  }

  return { gx: bestGx, gy: bestGy };
}

function getInterpolatedElevation(state: GameState, gx: number, gy: number): number {
  const fx = Math.floor(gx);
  const fy = Math.floor(gy);
  const tx = gx - fx;
  const ty = gy - fy;
  const e00 = getEffectiveTileElevation(state, fx, fy);
  const e10 = getEffectiveTileElevation(state, fx + 1, fy);
  const e01 = getEffectiveTileElevation(state, fx, fy + 1);
  const e11 = getEffectiveTileElevation(state, fx + 1, fy + 1);
  const e0 = e00 + (e10 - e00) * tx;
  const e1 = e01 + (e11 - e01) * tx;
  return e0 + (e1 - e0) * ty;
}

export function biomeTopColor(tile: Tile, timeSec: number, staticWater = false): string {
  const shade = Math.round(5 * Math.sin(tile.x * .47 + tile.y * .28) + 4 * Math.cos(tile.y * .74 - tile.x * .17) + 4 * noise(tile.x, tile.y) - 2);
  if (tile.biome === 'water') {
    if (staticWater) return 'rgb(33, 125, 160)';
    const shimmer = Math.sin(timeSec * 2 + tile.x * 0.6 + tile.y * 0.4) * 5;
    return `rgb(${40 + Math.round(shimmer)}, ${96 + Math.round(shimmer)}, 138)`;
  }

  switch (tile.biome) {
    case 'sand':
      return `rgb(${214 + shade}, ${191 + shade}, ${143 + shade})`;
    case 'fertile':
      return `rgb(${119 + shade}, ${161 + shade}, ${74 + shade})`;
    case 'forest':
      return `rgb(${77 + shade}, ${130 + shade}, ${86 + shade})`;
    case 'rock':
      return `rgb(${132 + shade}, ${145 + shade}, ${151 + shade})`;
    case 'hill':
      return `rgb(${115 + shade}, ${149 + shade}, ${96 + shade})`;
    case 'mountain':
      return `rgb(${111 + shade}, ${125 + shade}, ${141 + shade})`;
    default:
      return `rgb(${131 + shade}, ${166 + shade}, ${99 + shade})`;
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

  // Left and right cliff edges for 2.5D terrain depth
  if (tile.elevation > 0) {
    const skirt = Math.min(cliffH, 16 * z);
    ctx.beginPath();
    ctx.moveTo(sx - hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx, sy + hh + skirt);
    ctx.lineTo(sx - hw, sy + skirt);
    ctx.closePath();
    ctx.fillStyle = tile.biome === 'mountain' || tile.biome === 'rock' ? '#5A5E64' : '#806345';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sx + hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx, sy + hh + skirt);
    ctx.lineTo(sx + hw, sy + skirt);
    ctx.closePath();
    ctx.fillStyle = tile.biome === 'mountain' || tile.biome === 'rock' ? '#45484E' : '#634e40';
    ctx.fill();
  }

  // Top face
  ctx.beginPath();
  ctx.moveTo(sx, sy - hh);
  ctx.lineTo(sx + hw, sy);
  ctx.lineTo(sx, sy + hh);
  ctx.lineTo(sx - hw, sy);
  ctx.closePath();
  ctx.fillStyle = biomeTopColor(tile, timeSec, staticWater);
  ctx.fill();
  // Seal the subpixel cracks between adjacent tiles before painting surface detail.
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = ctx.fillStyle;
  ctx.stroke();
  groundCover(ctx, tile, sx, sy, z);

  if (showGrid && tile.biome !== 'water') {
    ctx.strokeStyle = 'rgba(22, 43, 58, 0.19)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function worldDeltaToIso(
  sx: number,
  sy: number,
  dx: number,
  dy: number,
  rot: Direction,
  hw: number,
  hh: number
): { x: number; y: number } {
  let drx = dx;
  let dry = dy;
  if (rot === 1) {
    drx = -dy;
    dry = dx;
  } else if (rot === 2) {
    drx = -dx;
    dry = -dy;
  } else if (rot === 3) {
    drx = dy;
    dry = -dx;
  }
  return {
    x: sx + (drx - dry) * hw,
    y: sy + (drx + dry) * hh,
  };
}

function drawWaterTileBaseDetail(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  tile: Pick<Tile, 'x' | 'y'>,
  state: GameState,
  rot: Direction
): void {
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const gx = tile.x;
  const gy = tile.y;

  const isWater = (x: number, y: number): boolean => {
    const nb = getTile(state, x, y);
    return !nb || nb.biome === 'water';
  };

  const wN = isWater(gx, gy - 1);
  const wE = isWater(gx + 1, gy);
  const wS = isWater(gx, gy + 1);
  const wW = isWater(gx - 1, gy);
  const wNE = isWater(gx + 1, gy - 1);
  const wSE = isWater(gx + 1, gy + 1);
  const wSW = isWater(gx - 1, gy + 1);
  const wNW = isWater(gx - 1, gy - 1);

  const isCoastal = !wN || !wE || !wS || !wW || !wNE || !wSE || !wSW || !wNW;
  const isDeep =
    !isCoastal &&
    isWater(gx, gy - 2) &&
    isWater(gx + 2, gy) &&
    isWater(gx, gy + 2) &&
    isWater(gx - 2, gy);

  // 1. Bathymetric depth tint (shallow turquoise near coast, rich cobalt-navy in deep water)
  if (isCoastal) {
    ctx.beginPath();
    ctx.moveTo(sx, sy - hh);
    ctx.lineTo(sx + hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx - hw, sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(72, 168, 184, 0.24)';
    ctx.fill();
  } else if (isDeep) {
    ctx.beginPath();
    ctx.moveTo(sx, sy - hh);
    ctx.lineTo(sx + hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx - hw, sy);
    ctx.closePath();
    ctx.fillStyle = DEEP_SEA;
    ctx.fill();
    ctx.strokeStyle = DEEP_SEA;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 2. Subtle organic water caustic & submerged ripple texture baked into chunk
  const h1 = hashOil2D(gx, gy, 201);
  const h2 = hashOil2D(gx, gy, 202);
  const h3 = hashOil2D(gx, gy, 203);
  const pA = worldDeltaToIso(sx, sy, (h1 - 0.5) * 0.35, (h2 - 0.5) * 0.35, rot, hw, hh);
  ctx.fillStyle = isCoastal ? 'rgba(130, 212, 232, 0.14)' : 'rgba(98, 176, 216, 0.09)';
  ctx.beginPath();
  ctx.ellipse(pA.x, pA.y, hw * (0.26 + h3 * 0.12), hh * (0.2 + h3 * 0.08), -0.35, 0, Math.PI * 2);
  ctx.fill();

  const pB = worldDeltaToIso(sx, sy, (h2 - 0.5) * 0.38, (h3 - 0.5) * 0.38, rot, hw, hh);
  ctx.fillStyle = 'rgba(12, 36, 62, 0.11)';
  ctx.beginPath();
  ctx.ellipse(pB.x, pB.y, hw * 0.22, hh * 0.16, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // 3. Soft sandy shallow bank & shoreline foam fringe along land edges
  const drawShoreEdge = (dx0: number, dy0: number, dx1: number, dy1: number, inDx: number, inDy: number) => {
    const e0 = worldDeltaToIso(sx, sy, dx0, dy0, rot, hw, hh);
    const e1 = worldDeltaToIso(sx, sy, dx1, dy1, rot, hw, hh);
    const i1 = worldDeltaToIso(sx, sy, dx1 + inDx, dy1 + inDy, rot, hw, hh);
    const i0 = worldDeltaToIso(sx, sy, dx0 + inDx, dy0 + inDy, rot, hw, hh);
    ctx.fillStyle = 'rgba(176, 208, 198, 0.28)';
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.lineTo(e1.x, e1.y);
    ctx.lineTo(i1.x, i1.y);
    ctx.lineTo(i0.x, i0.y);
    ctx.closePath();
    ctx.fill();
  };

  if (!wN) drawShoreEdge(-0.5, -0.5, 0.5, -0.5, 0, 0.16);
  if (!wE) drawShoreEdge(0.5, -0.5, 0.5, 0.5, -0.16, 0);
  if (!wS) drawShoreEdge(0.5, 0.5, -0.5, 0.5, 0, -0.16);
  if (!wW) drawShoreEdge(-0.5, 0.5, -0.5, -0.5, 0.16, 0);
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
const TERRAIN_CACHE_ZOOM = 1.5;
let backdrop: {canvas:HTMLCanvasElement;key:string; world:GameState} | undefined;
let terrainWorld: GameState | undefined;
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

  const chunkKey = `${camRot}:${crx},${cry}`;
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
    if (item.tile.biome === 'water') {
      drawWaterTileBaseDetail(cctx, cx, cy, cacheZoom, item.tile, state, camRot);
    }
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
  if (terrainChunkCache.size > (cacheZoom > 1 ? 18 : 32)) {
    const oldestKey = terrainChunkCache.keys().next().value;
    if (oldestKey) terrainChunkCache.delete(oldestKey);
  }
  return entry;
}

interface DepositSpriteEntry {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  cacheZoom: number;
}

const DEPOSIT_CACHE_ZOOM = 1.5;
const DEPOSIT_SPRITE_MAX = 340;
const depositSpriteCache = new Map<string, DepositSpriteEntry>();

function renderWoodVariantRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  variant: number,
  isTemperate: boolean,
  isFast: boolean,
  showShadows: boolean,
  sway: number
): void {
  const vx = variant * 17 + 3;
  const vy = variant * 29 + 7;
  const h0 = hashOil2D(vx, vy, 101);
  const h1 = hashOil2D(vx, vy, 102);
  const h2 = hashOil2D(vx, vy, 103);
  const h3 = hashOil2D(vx, vy, 104);
  const h4 = hashOil2D(vx, vy, 105);

  interface TreeSpec {
    ox: number;
    oy: number;
    scale: number;
    isBroadleaf: boolean;
    hueShift: number;
  }

  const trees: TreeSpec[] = [
    {
      ox: -10 + (h0 - 0.5) * 5,
      oy: -4 + (h1 - 0.5) * 4,
      scale: 0.94 + h2 * 0.18,
      isBroadleaf: isTemperate && h3 < 0.36,
      hueShift: h4,
    },
    {
      ox: 7.5 + (h2 - 0.5) * 5,
      oy: 1.5 + (h3 - 0.5) * 4,
      scale: 0.8 + h0 * 0.16,
      isBroadleaf: isTemperate && h4 < 0.4,
      hueShift: h1,
    },
  ];
  if (!isFast && h4 > 0.42) {
    trees.push({
      ox: (h1 - 0.5) * 8,
      oy: 5 + (h0 - 0.5) * 3,
      scale: 0.62 + h3 * 0.14,
      isBroadleaf: isTemperate && h2 < 0.45,
      hueShift: h0,
    });
  }
  trees.sort((a, b) => a.oy - b.oy);

  for (const t of trees) {
    const s = t.scale * z * (isFast ? 1 : 1.22);
    const tx = sx + t.ox * z;
    const ty = sy + t.oy * z;

    if (showShadows) {
      ctx.fillStyle = 'rgba(10, 18, 12, 0.28)';
      ctx.beginPath();
      ctx.ellipse(tx + 3.2 * s, ty + 1.8 * s, 8.2 * s, 3.8 * s, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    const trunkH = (t.isBroadleaf ? 9.5 : 8.2) * s;
    const trunkW = 2.0 * s;
    const topSway = sway * 0.25 * t.scale;
    ctx.fillStyle = '#3B2516';
    ctx.beginPath();
    ctx.moveTo(tx - trunkW * 1.15, ty + 1.1 * s);
    ctx.lineTo(tx - trunkW * 0.6 + topSway, ty - trunkH);
    ctx.lineTo(tx + trunkW * 0.6 + topSway, ty - trunkH);
    ctx.lineTo(tx + trunkW * 1.15, ty + 1.1 * s);
    ctx.quadraticCurveTo(tx, ty + 2.0 * s, tx - trunkW * 1.15, ty + 1.1 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#6E4A30';
    ctx.beginPath();
    ctx.moveTo(tx - trunkW * 1.05, ty + 1.0 * s);
    ctx.lineTo(tx - trunkW * 0.55 + topSway, ty - trunkH);
    ctx.lineTo(tx + topSway, ty - trunkH);
    ctx.lineTo(tx - trunkW * 0.1, ty + 1.4 * s);
    ctx.closePath();
    ctx.fill();

    if (t.isBroadleaf) {
      const cSway = sway * 0.75 * t.scale;
      const cx = tx + cSway;
      const cy = ty - 12.5 * s;

      const darkCol = t.hueShift > 0.5 ? '#1e4b40' : '#214b34';
      const midCol = t.hueShift > 0.5 ? '#428345' : '#649642';
      const litCol = t.hueShift > 0.5 ? '#81b844' : '#a7c652';
      const hiCol = t.hueShift > 0.5 ? '#6BB35E' : '#74BA65';

      ctx.fillStyle = darkCol;
      ctx.beginPath();
      ctx.ellipse(cx + 2.6 * s, cy + 1.4 * s, 6.2 * s, 5.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = midCol;
      ctx.beginPath();
      ctx.ellipse(cx - 2.4 * s, cy + 1.6 * s, 5.6 * s, 4.7 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = midCol;
      ctx.beginPath();
      ctx.ellipse(cx + 0.3 * s, cy - 0.8 * s, 6.4 * s, 5.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = litCol;
      ctx.beginPath();
      ctx.ellipse(cx - 1.8 * s, cy - 2.2 * s, 5.0 * s, 4.3 * s, -0.2, 0, Math.PI * 2);
      ctx.fill();

      if (!isFast) {
        ctx.fillStyle = hiCol;
        ctx.beginPath();
        ctx.ellipse(cx - 2.3 * s, cy - 3.6 * s, 3.1 * s, 2.4 * s, -0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(18, 36, 20, 0.35)';
        ctx.lineWidth = Math.max(0.6, 0.8 * z);
        ctx.beginPath();
        ctx.ellipse(cx + 0.2 * s, cy - 0.4 * s, 7.6 * s, 6.4 * s, 0, 0.15, Math.PI * 0.9);
        ctx.stroke();
      }
    } else {
      const tiers = isFast
        ? [
            { baseY: -5.5, h: 10.5, rad: 8.2, swayMul: 0.45 },
            { baseY: -12.0, h: 10.5, rad: 6.0, swayMul: 0.95 },
          ]
        : [
            { baseY: -5.0, h: 9.2, rad: 8.5, swayMul: 0.35 },
            { baseY: -10.2, h: 9.0, rad: 6.8, swayMul: 0.65 },
            { baseY: -15.2, h: 8.8, rad: 4.8, swayMul: 1.0 },
          ];

      const darkPine = t.hueShift > 0.5 ? '#133c3c' : '#1a4742';
      const midPine = t.hueShift > 0.5 ? '#24614c' : '#27705a';
      const litPine = t.hueShift > 0.5 ? '#47895a' : '#519961';
      const tipPine = '#96c665';

      for (let ti = 0; ti < tiers.length; ti++) {
        const tier = tiers[ti];
        const bY = ty + tier.baseY * s;
        const tipX = tx + sway * tier.swayMul * t.scale;
        const tipY = bY - tier.h * s;
        const r = tier.rad * s;
        const belly = 2.4 * s * (r / (8.5 * s));
        const cxBase = tx + sway * tier.swayMul * 0.35 * t.scale;

        if (!isFast && ti > 0) {
          ctx.fillStyle = 'rgba(10, 22, 13, 0.35)';
          ctx.beginPath();
          ctx.ellipse(cxBase, bY + 1.0 * s, r * 0.72, belly * 0.75, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = darkPine;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(cxBase + r, bY);
        ctx.quadraticCurveTo(cxBase, bY + belly * 1.5, cxBase - r, bY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = midPine;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(cxBase + r * 0.22, bY + belly * 0.72);
        ctx.quadraticCurveTo(cxBase - r * 0.45, bY + belly * 0.9, cxBase - r, bY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = litPine;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(cxBase - r * 0.28, bY + belly * 0.58);
        ctx.lineTo(cxBase - r, bY);
        ctx.closePath();
        ctx.fill();

        if (!isFast && ti === tiers.length - 1) {
          ctx.fillStyle = tipPine;
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(cxBase - r * 0.38, bY + belly * 0.15);
          ctx.lineTo(cxBase - r * 0.85, bY - 0.5 * s);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (!isFast) {
      ctx.fillStyle = '#3C6938';
      ctx.beginPath();
      ctx.ellipse(tx - 1.2 * s, ty + 1.4 * s, 2.3 * s, 1.1 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function getOrCreateDepositSprite(
  key: string,
  logicalW: number,
  logicalH: number,
  anchorLogicalX: number,
  anchorLogicalY: number,
  drawFn: (sctx: CanvasRenderingContext2D, ax: number, ay: number, cz: number) => void
): DepositSpriteEntry | null {
  const existing = depositSpriteCache.get(key);
  if (existing) {
    depositSpriteCache.delete(key);
    depositSpriteCache.set(key, existing);
    return existing;
  }
  if (typeof document === 'undefined') return null;

  const cz = DEPOSIT_CACHE_ZOOM;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(logicalW * cz));
  canvas.height = Math.max(1, Math.ceil(logicalH * cz));
  const sctx = canvas.getContext('2d');
  if (!sctx) return null;

  const ax = anchorLogicalX * cz;
  const ay = anchorLogicalY * cz;
  drawFn(sctx, ax, ay, cz);

  const entry: DepositSpriteEntry = { canvas, anchorX: ax, anchorY: ay, cacheZoom: cz };
  depositSpriteCache.set(key, entry);
  if (depositSpriteCache.size > DEPOSIT_SPRITE_MAX) {
    const oldest = depositSpriteCache.keys().next().value;
    if (oldest) depositSpriteCache.delete(oldest);
  }
  return entry;
}

function blitDepositSprite(
  ctx: CanvasRenderingContext2D,
  entry: DepositSpriteEntry,
  sx: number,
  sy: number,
  z: number
): void {
  const scale = z / entry.cacheZoom;
  ctx.drawImage(
    entry.canvas,
    sx - entry.anchorX * scale,
    sy - entry.anchorY * scale,
    entry.canvas.width * scale,
    entry.canvas.height * scale
  );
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

  const fx = getRenderEffectsConfig();

  if (tile.deposit === 'wood') {
    const isFast = z < 0.45 || fx.quality === 'ultra_low' || fx.quality === 'performance';
    const isTemperate = tile.biome === 'grassland' || tile.biome === 'forest';
    const variant = Math.abs((tile.x * 73856093) ^ (tile.y * 19349663)) % 16;
    const animateSway = fx.showAmbientAnimations && z >= 0.68 && !isFast;
    const SWAY_PHASES = 16;
    const phaseIdx = animateSway
      ? Math.floor(
          ((((timeSec * 1.45 + (variant % 6) * 0.85) % (Math.PI * 2)) + Math.PI * 2) %
            (Math.PI * 2)) /
            (Math.PI * 2) *
            SWAY_PHASES
        ) % SWAY_PHASES
      : -1;
    const key = `wood|v${variant}|t${isTemperate ? 1 : 0}|f${isFast ? 1 : 0}|sh${fx.showShadows ? 1 : 0}|p${phaseIdx}`;
    const sprite = getOrCreateDepositSprite(key, 68, 64, 34, 45, (sctx, ax, ay, cz) => {
      const sway =
        phaseIdx >= 0 ? Math.sin((phaseIdx / SWAY_PHASES) * Math.PI * 2) * 1.15 * cz : 0;
      renderWoodVariantRaw(sctx, ax, ay, cz, variant, isTemperate, isFast, fx.showShadows, sway);
    });
    if (sprite) {
      blitDepositSprite(ctx, sprite, sx, sy, z);
      return;
    }
    const sway = animateSway
      ? Math.sin(timeSec * 1.45 + tile.x * 0.73 + tile.y * 0.51) * 1.15 * z
      : 0;
    renderWoodVariantRaw(ctx, sx, sy, z, variant, isTemperate, isFast, fx.showShadows, sway);
    return;
  }

  // Expansion scifi-industrial crystalline & metallic mineral outcrops
  if (isExpansionDeposit(tile.deposit)) {
    const meta = EXPANSION_MINERALS[tile.deposit];
    const dark = meta.color;
    const light = meta.accentColor;

    if (meta.glowColor) {
      // Crystalline shard spires (azurite, crystallis, voltarite, aurorite, xenocrystal)
      const pulse = fx.showAmbientAnimations && !fx.noFlashes
        ? 0.88 + Math.sin(timeSec * 2.2 + tile.x * 0.7 + tile.y) * 0.12
        : 1;
      const drawSpires = (tCtx: CanvasRenderingContext2D, tx: number, ty: number, tz: number, p: number) => {
        if (fx.showShadows) {
          tCtx.fillStyle = 'rgba(12, 16, 22, 0.35)';
          tCtx.beginPath();
          tCtx.ellipse(tx, ty + 2 * tz, 11 * tz, 5.5 * tz, 0, 0, Math.PI * 2);
          tCtx.fill();
        }
        const spires = [
          [-6, 1, 9.5, -0.18],
          [0, -1, 13.0, 0.04],
          [6, 2, 8.5, 0.2],
        ];
        for (const [ox, oy, h, tilt] of spires) {
          const bx = tx + ox * tz;
          const by = ty + oy * tz;
          const tipX = bx + tilt * h * tz;
          const tipY = by - h * tz * p;
          tCtx.fillStyle = dark;
          tCtx.beginPath();
          tCtx.moveTo(bx - 3.6 * tz, by + 1 * tz);
          tCtx.lineTo(tipX, tipY);
          tCtx.lineTo(bx + 3.6 * tz, by + 1 * tz);
          tCtx.closePath();
          tCtx.fill();

          tCtx.fillStyle = light;
          tCtx.beginPath();
          tCtx.moveTo(bx - 3.6 * tz, by + 1 * tz);
          tCtx.lineTo(tipX, tipY);
          tCtx.lineTo(bx, by + 1.5 * tz);
          tCtx.closePath();
          tCtx.fill();

          tCtx.strokeStyle = 'rgba(16, 20, 26, 0.55)';
          tCtx.lineWidth = Math.max(0.7, 0.9 * tz);
          tCtx.stroke();
        }
      };

      if (!fx.showAmbientAnimations || z < 0.65) {
        const sprite = getOrCreateDepositSprite(
          `exp_glow|${tile.deposit}|sh${fx.showShadows ? 1 : 0}`,
          36,
          32,
          18,
          20,
          (sctx, ax, ay, cz) => drawSpires(sctx, ax, ay, cz, 1)
        );
        if (sprite) {
          blitDepositSprite(ctx, sprite, sx, sy, z);
          return;
        }
      }
      drawSpires(ctx, sx, sy, z, pulse);
      return;
    }

    // Static metallic expansion mineral nodules
    const sprite = getOrCreateDepositSprite(
      `exp_met|${tile.deposit}|sh${fx.showShadows ? 1 : 0}`,
      36,
      26,
      18,
      14,
      (sctx, ax, ay, cz) => {
        if (fx.showShadows) {
          sctx.fillStyle = 'rgba(12, 16, 22, 0.35)';
          sctx.beginPath();
          sctx.ellipse(ax, ay + 2 * cz, 11 * cz, 5.5 * cz, 0, 0, Math.PI * 2);
          sctx.fill();
        }
        const veins = [
          [-6, 1, 7.5],
          [5, -2, 6.5],
          [0, 3, 8.5],
        ];
        for (const [ox, oy, r] of veins) {
          const vx = ax + ox * cz;
          const vy = ay + oy * cz;
          sctx.fillStyle = dark;
          sctx.beginPath();
          sctx.moveTo(vx - r * cz, vy + 2 * cz);
          sctx.lineTo(vx - r * 0.5 * cz, vy - r * 0.75 * cz);
          sctx.lineTo(vx + r * 0.45 * cz, vy - r * 0.85 * cz);
          sctx.lineTo(vx + r * cz, vy + 1.5 * cz);
          sctx.lineTo(vx, vy + 3.5 * cz);
          sctx.closePath();
          sctx.fill();

          sctx.fillStyle = light;
          sctx.beginPath();
          sctx.moveTo(vx - r * cz, vy + 2 * cz);
          sctx.lineTo(vx - r * 0.5 * cz, vy - r * 0.75 * cz);
          sctx.lineTo(vx + r * 0.25 * cz, vy - r * 0.35 * cz);
          sctx.lineTo(vx, vy + 3.5 * cz);
          sctx.closePath();
          sctx.fill();
        }
      }
    );
    if (sprite) {
      blitDepositSprite(ctx, sprite, sx, sy, z);
    }
    return;
  }

  if (tile.deposit === 'oil') {
    // Connected oil puddles are rendered in a batched multi-layer pass before sceneItems
    return;
  }

  // Standard mineral outcrops (cached per deposit type)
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

  const variant = Math.floor(noise(tile.x, tile.y) * 6);
  const sprite = getOrCreateDepositSprite(
    `std|${tile.deposit}|${variant}|${+fx.showShadows}`,
    50, 36, 25, 21,
    (c, x, y, scale) => oreCluster(c, x,y,scale,dark,light,variant)
  );
  if (sprite) {
    blitDepositSprite(ctx, sprite, sx, sy, z);
  }
}

function hashOil2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1013904223) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawConnectedOilPuddles(
  ctx: CanvasRenderingContext2D,
  entries: Array<{ tile: Tile; sx: number; sy: number }>,
  state: GameState,
  rot: Direction,
  z: number,
  timeSec: number
): void {
  if (entries.length === 0) return;

  const fx = getRenderEffectsConfig();
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;

  const toPt = (sx: number, sy: number, dx: number, dy: number): { x: number; y: number } => {
    let drx = dx;
    let dry = dy;
    if (rot === 1) {
      drx = -dy;
      dry = dx;
    } else if (rot === 2) {
      drx = -dx;
      dry = -dy;
    } else if (rot === 3) {
      drx = dy;
      dry = -dx;
    }
    return {
      x: sx + (drx - dry) * hw,
      y: sy + (drx + dry) * hh,
    };
  };

  const isOilAt = (gx: number, gy: number, baseElev: number): boolean => {
    const nb = getTile(state, gx, gy);
    if (!nb || nb.elevation !== baseElev) return false;
    if (nb.buildingId && state.buildings[nb.buildingId]?.defId === 'oil_pump') return true;
    return nb.deposit === 'oil' && nb.depositAmount > 0;
  };

  const sharedEdgeChannel = (ax: number, ay: number, bx: number, by: number): [number, number] => {
    const p0x = ax < bx || (ax === bx && ay < by) ? ax : bx;
    const p0y = ax < bx || (ax === bx && ay < by) ? ay : by;
    const p1x = p0x === ax && p0y === ay ? bx : ax;
    const p1y = p0x === ax && p0y === ay ? by : ay;
    const shift = (hashOil2D(p0x, p0y, p1x * 31 + p1y * 17 + 11) - 0.5) * 0.1;
    const halfW = 0.36 + hashOil2D(p0x, p0y, p1x * 19 + p1y * 29 + 23) * 0.08;
    return [shift, halfW];
  };

  interface OilGeo {
    tile: Tile;
    sx: number;
    sy: number;
    connN: boolean;
    connE: boolean;
    connS: boolean;
    connW: boolean;
    connNE: boolean;
    connSE: boolean;
    connSW: boolean;
    connNW: boolean;
    nShift: number;
    nW: number;
    eShift: number;
    eW: number;
    sShift: number;
    sW: number;
    wShift: number;
    wW: number;
  }

  const oilList: OilGeo[] = entries.map(({ tile, sx, sy }) => {
    const gx = tile.x;
    const gy = tile.y;
    const elev = tile.elevation;
    const connN = isOilAt(gx, gy - 1, elev);
    const connE = isOilAt(gx + 1, gy, elev);
    const connS = isOilAt(gx, gy + 1, elev);
    const connW = isOilAt(gx - 1, gy, elev);
    const [nShift, nW] = sharedEdgeChannel(gx, gy, gx, gy - 1);
    const [eShift, eW] = sharedEdgeChannel(gx, gy, gx + 1, gy);
    const [sShift, sW] = sharedEdgeChannel(gx, gy, gx, gy + 1);
    const [wShift, wW] = sharedEdgeChannel(gx, gy, gx - 1, gy);
    return {
      tile,
      sx,
      sy,
      connN,
      connE,
      connS,
      connW,
      connNE: connN && connE && isOilAt(gx + 1, gy - 1, elev),
      connSE: connE && connS && isOilAt(gx + 1, gy + 1, elev),
      connSW: connS && connW && isOilAt(gx - 1, gy + 1, elev),
      connNW: connW && connN && isOilAt(gx - 1, gy - 1, elev),
      nShift,
      nW,
      eShift,
      eW,
      sShift,
      sW,
      wShift,
      wW,
    };
  });

  const tracePuddleSpline = (g: OilGeo, pad: number) => {
    const { x: gx, y: gy } = g.tile;
    const pts: Array<{ x: number; y: number }> = [];
    const add = (dx: number, dy: number) => pts.push(toPt(g.sx, g.sy, dx, dy));

    // North edge
    if (g.connN) {
      if (!g.connNW) add(g.nShift - (g.nW + pad), -0.52);
      add(g.nShift, -0.52);
      if (!g.connNE) add(g.nShift + (g.nW + pad), -0.52);
    } else {
      add((hashOil2D(gx, gy, 1) - 0.5) * 0.14, -(0.34 + hashOil2D(gx, gy, 2) * 0.09 + pad));
    }

    // NE corner
    if (g.connNE) {
      add(0.35, -0.53);
      add(0.53, -0.53);
      add(0.53, -0.35);
    } else if (g.connN && g.connE) {
      add(0.39 + pad * 0.65, -0.39 - pad * 0.65);
    } else if (g.connN) {
      add(0.41 + pad, -0.44);
    } else if (g.connE) {
      add(0.44, -0.41 - pad);
    } else {
      const rNE = 0.27 + hashOil2D(gx, gy, 3) * 0.1 + pad;
      add(rNE, -rNE);
    }

    // East edge
    if (g.connE) {
      if (!g.connNE) add(0.52, g.eShift - (g.eW + pad));
      add(0.52, g.eShift);
      if (!g.connSE) add(0.52, g.eShift + (g.eW + pad));
    } else {
      add(0.34 + hashOil2D(gx, gy, 4) * 0.09 + pad, (hashOil2D(gx, gy, 5) - 0.5) * 0.14);
    }

    // SE corner
    if (g.connSE) {
      add(0.53, 0.35);
      add(0.53, 0.53);
      add(0.35, 0.53);
    } else if (g.connE && g.connS) {
      add(0.39 + pad * 0.65, 0.39 + pad * 0.65);
    } else if (g.connE) {
      add(0.44, 0.41 + pad);
    } else if (g.connS) {
      add(0.41 + pad, 0.44);
    } else {
      const rSE = 0.27 + hashOil2D(gx, gy, 6) * 0.1 + pad;
      add(rSE, rSE);
    }

    // South edge
    if (g.connS) {
      if (!g.connSE) add(g.sShift + (g.sW + pad), 0.52);
      add(g.sShift, 0.52);
      if (!g.connSW) add(g.sShift - (g.sW + pad), 0.52);
    } else {
      add((hashOil2D(gx, gy, 7) - 0.5) * 0.14, 0.34 + hashOil2D(gx, gy, 8) * 0.09 + pad);
    }

    // SW corner
    if (g.connSW) {
      add(-0.35, 0.53);
      add(-0.53, 0.53);
      add(-0.53, 0.35);
    } else if (g.connS && g.connW) {
      add(-0.39 - pad * 0.65, 0.39 + pad * 0.65);
    } else if (g.connS) {
      add(-0.41 - pad, 0.44);
    } else if (g.connW) {
      add(-0.44, 0.41 + pad);
    } else {
      const rSW = 0.27 + hashOil2D(gx, gy, 9) * 0.1 + pad;
      add(-rSW, rSW);
    }

    // West edge
    if (g.connW) {
      if (!g.connSW) add(-0.52, g.wShift + (g.wW + pad));
      add(-0.52, g.wShift);
      if (!g.connNW) add(-0.52, g.wShift - (g.wW + pad));
    } else {
      add(-(0.34 + hashOil2D(gx, gy, 10) * 0.09 + pad), (hashOil2D(gx, gy, 11) - 0.5) * 0.14);
    }

    // NW corner
    if (g.connNW) {
      add(-0.53, -0.35);
      add(-0.53, -0.53);
      add(-0.35, -0.53);
    } else if (g.connW && g.connN) {
      add(-0.39 - pad * 0.65, -0.39 - pad * 0.65);
    } else if (g.connW) {
      add(-0.44, -0.41 - pad);
    } else if (g.connN) {
      add(-0.41 - pad, -0.44);
    } else {
      const rNW = 0.27 + hashOil2D(gx, gy, 12) * 0.1 + pad;
      add(-rNW, -rNW);
    }

    const n = pts.length;
    const startX = (pts[n - 1].x + pts[0].x) * 0.5;
    const startY = (pts[n - 1].y + pts[0].y) * 0.5;
    ctx.moveTo(startX, startY);
    for (let i = 0; i < n; i++) {
      const c = pts[i];
      const next = pts[(i + 1) % n];
      ctx.quadraticCurveTo(c.x, c.y, (c.x + next.x) * 0.5, (c.y + next.y) * 0.5);
    }
    ctx.closePath();
  };

  // Layer 1: Oil-soaked dark earth seepage rim around the entire merged puddle
  ctx.beginPath();
  for (const g of oilList) {
    tracePuddleSpline(g, 0.068);
  }
  ctx.fillStyle = 'rgba(30, 24, 18, 0.72)';
  ctx.fill();

  // Layer 1.5: Wet glossy meniscus rim along the puddle shoreline
  ctx.beginPath();
  for (const g of oilList) {
    tracePuddleSpline(g, 0.014);
  }
  ctx.fillStyle = '#2B3540';
  ctx.fill();

  // Layer 2: Seamless deep viscous crude oil body
  ctx.beginPath();
  for (const g of oilList) {
    tracePuddleSpline(g, 0);
  }
  ctx.fillStyle = '#0D1015';
  ctx.fill();

  if (z < 0.55 || fx.quality === 'performance' || fx.quality === 'ultra_low') return;

  // Layer 3: Deeper crude pockets, iridescent petrol film sheen, specular highlights & subtle crude bubbles
  for (const g of oilList) {
    const gx = g.tile.x;
    const gy = g.tile.y;
    const shimmer = fx.showAmbientAnimations ? Math.sin(timeSec * 1.15 + gx * 0.8 + gy * 0.6) : 0;

    // Deep pitch-black crude basin pocket
    const ox = (hashOil2D(gx, gy, 31) - 0.5) * 0.14;
    const oy = (hashOil2D(gx, gy, 32) - 0.5) * 0.14;
    const cPt = toPt(g.sx, g.sy, ox, oy);
    ctx.fillStyle = 'rgba(4, 5, 8, 0.62)';
    ctx.beginPath();
    ctx.ellipse(cPt.x, cPt.y, hw * 0.34, hh * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iridescent petrol slick streaks (teal-cyan & faint violet oil-film interference)
    const sheenShift = shimmer * 1.1 * z;
    ctx.fillStyle = 'rgba(64, 138, 145, 0.22)';
    ctx.beginPath();
    ctx.ellipse(
      cPt.x - 2.2 * z + sheenShift,
      cPt.y - 0.9 * z,
      hw * 0.24,
      hh * 0.14,
      -0.25,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.fillStyle = 'rgba(132, 84, 166, 0.16)';
    ctx.beginPath();
    ctx.ellipse(
      cPt.x + 1.8 * z - sheenShift * 0.7,
      cPt.y + 0.7 * z,
      hw * 0.17,
      hh * 0.1,
      0.22,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Flowing oil sheen bridging into connected neighbors
    if (g.connE) {
      const ePt = toPt(g.sx, g.sy, 0.5, g.eShift);
      ctx.fillStyle = 'rgba(72, 128, 152, 0.16)';
      ctx.beginPath();
      ctx.ellipse(ePt.x, ePt.y, hw * 0.22, hh * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.connS) {
      const sPt = toPt(g.sx, g.sy, g.sShift, 0.5);
      ctx.fillStyle = 'rgba(72, 128, 152, 0.16)';
      ctx.beginPath();
      ctx.ellipse(sPt.x, sPt.y, hw * 0.22, hh * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp liquid sky reflection crescent & slow bubbling crude ring
    if (z >= 0.55) {
      ctx.strokeStyle = 'rgba(172, 206, 236, 0.28)';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.beginPath();
      ctx.ellipse(cPt.x - 1.5 * z, cPt.y - 1.2 * z, hw * 0.16, hh * 0.08, -0.2, Math.PI * 1.05, Math.PI * 1.85);
      ctx.stroke();

      if (hashOil2D(gx, gy, 41) > 0.35) {
        const bCycle = fx.showAmbientAnimations ? (timeSec * 0.35 + hashOil2D(gx, gy, 42) * 3) % 1 : 0.45;
        const bPt = toPt(g.sx, g.sy, (hashOil2D(gx, gy, 43) - 0.5) * 0.25, (hashOil2D(gx, gy, 44) - 0.5) * 0.25);
        const br = (0.9 + bCycle * 1.6) * z;
        ctx.strokeStyle = `rgba(140, 175, 208, ${(1 - bCycle) * 0.38})`;
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.beginPath();
        ctx.ellipse(bPt.x, bPt.y, br * 1.4, br * 0.72, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}

// Open ocean has no game tiles, ownership or collision data.
type SeaEntry = { tile: Pick<Tile, 'x' | 'y'>; sx: number; sy: number };
const DEEP_SEA = 'rgb(28, 103, 138)';

let waterWaveMaskCanvas: HTMLCanvasElement | null = null;
let waveFrame: {world:GameState;key:string;x:number;y:number;w:number;h:number;dpr:number} | undefined;

function drawConnectedWaterWaves(
  ctx: CanvasRenderingContext2D,
  visibleEntries: Array<{ tile: Tile; sx: number; sy: number }>,
  sea: SeaEntry[],
  state: GameState,
  rot: Direction,
  z: number,
  viewW: number,
  viewH: number,
  timeSec: number,
  animate: boolean,
  isLowPerf: boolean
): void {
  const fx = getRenderEffectsConfig();
  if (fx.quality === 'ultra_low' || z < 0.28) return;

  if (!visibleEntries.length && !sea.length) return;
  const first=visibleEntries[0] ?? sea[0];
  const rate=fx.quality==='ultra'?60:fx.quality==='high'?30:isLowPerf?10:20;
  const maskKey=[state.terrainRevision,rot,first.tile.x,first.tile.y,first.sx,first.sy,z,
    viewW,viewH,fx.quality,fx.showBuildingDetails,animate?Math.floor(timeSec*rate):-1,ctx.getTransform().a].join('|');
  if (waveFrame?.world===state && waveFrame.key===maskKey && waterWaveMaskCanvas) {
    const {w,h,x,y,dpr}=waveFrame;
    ctx.drawImage(waterWaveMaskCanvas,0,0,w*dpr,h*dpr,x,y,w,h);
    return;
  }
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const waterEntries: SeaEntry[] = [];
  let minWSx = Infinity;
  let maxWSx = -Infinity;
  let minWSy = Infinity;
  let maxWSy = -Infinity;

  for (let i = 0; i < visibleEntries.length; i++) {
    const entry = visibleEntries[i];
    if (entry.tile.biome === 'water') {
      waterEntries.push(entry);
      if (entry.sx < minWSx) minWSx = entry.sx;
      if (entry.sx > maxWSx) maxWSx = entry.sx;
      if (entry.sy < minWSy) minWSy = entry.sy;
      if (entry.sy > maxWSy) maxWSy = entry.sy;
    }
  }
  for (const entry of sea) {
    waterEntries.push(entry);
    minWSx = Math.min(minWSx, entry.sx);
    maxWSx = Math.max(maxWSx, entry.sx);
    minWSy = Math.min(minWSy, entry.sy);
    maxWSy = Math.max(maxWSy, entry.sy);
  }
  if (waterEntries.length === 0) return;

  const left = Math.max(0, Math.floor(minWSx - hw - 6 * z));
  const top = Math.max(0, Math.floor(minWSy - hh - 6 * z));
  const right = Math.min(viewW, Math.ceil(maxWSx + hw + 6 * z));
  const bottom = Math.min(viewH, Math.ceil(maxWSy + hh + 6 * z));
  const boxW = right - left;
  const boxH = bottom - top;
  if (boxW <= 0 || boxH <= 0) return;

  const tilesArr = state.tiles;
  const mapW = state.width;
  const mapH = state.height;

  const hasAdjacentWater = (gx: number, gy: number, range: number): boolean => {
    const x0 = Math.max(0, gx - range);
    const x1 = Math.min(mapW - 1, gx + range);
    const y0 = Math.max(0, gy - range);
    const y1 = Math.min(mapH - 1, gy + range);
    for (let y = y0; y <= y1; y++) {
      const row = y * mapW;
      for (let x = x0; x <= x1; x++) {
        if (tilesArr[row + x].biome === 'water') return true;
      }
    }
    return false;
  };

  const landOccluders: Array<{ tile: Tile; sx: number; sy: number }> = [];
  for (let i = 0; i < visibleEntries.length; i++) {
    const entry = visibleEntries[i];
    const lt = entry.tile;
    if (lt.biome === 'water') continue;
    const skirtPad = lt.elevation > 0 ? Math.min((lt.elevation * ELEV_STEP + 6) * z, 16 * z) : 0;
    if (
      entry.sx + hw >= left &&
      entry.sx - hw <= right &&
      entry.sy + hh + skirtPad >= top &&
      entry.sy - hh <= bottom &&
      hasAdjacentWater(lt.x, lt.y, lt.elevation > 0 ? 2 : 1)
    ) {
      landOccluders.push(entry);
    }
  }

  const t = animate ? timeSec : 0;
  const STEPS = z >= 1.1 ? 3 : 2;
  const invSteps = 1 / STEPS;

  const troughSegs: number[] = [];
  const crestSegs: number[] = [];
  const rippleSegs: number[] = [];
  const surfSegs: number[] = [];

  const drawSecondary = !isLowPerf && z >= 0.65 && fx.showBuildingDetails;
  const troughShiftY = 0.8 * z;
  const crestShiftY = -0.7 * z;

  const emitWave = (
    sx: number,
    sy: number,
    gx: number,
    gy: number,
    m: number,
    spacing: number,
    offset: number,
    amp: number,
    freq: number,
    phaseRate: number,
    seedMul: number,
    primaryOutA: number[],
    primaryOutB: number[] | null
  ) => {
    const x0 = gx - 0.5;
    const x1 = gx + 0.5;
    const y0 = gy - 0.5;
    const y1 = gy + 0.5;

    const minVal = Math.min(y0 - m * x0, y0 - m * x1) - amp - 0.05;
    const maxVal = Math.max(y1 - m * x0, y1 - m * x1) + amp + 0.05;
    const nMin = Math.floor((minVal - offset) / spacing);
    const nMax = Math.ceil((maxVal - offset) / spacing);
    const tPhase = t * phaseRate;

    for (let n = nMin; n <= nMax; n++) {
      const c = offset + n * spacing;
      const nSeed = n * seedMul + tPhase;
      let prevX = x0;
      let prevY = m * prevX + c + amp * Math.sin(prevX * freq + nSeed);

      for (let s = 1; s <= STEPS; s++) {
        const curX = x0 + s * invSteps;
        const curY = m * curX + c + amp * Math.sin(curX * freq + nSeed);

        let ax = prevX;
        let ay = prevY;
        let bx = curX;
        let by = curY;
        prevX = curX;
        prevY = curY;

        if ((ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;

        const dySeg = by - ay;
        if (dySeg > 1e-6 || dySeg < -1e-6) {
          if (ay < y0) {
            const f = (y0 - ay) / dySeg;
            ax += f * (bx - ax);
            ay = y0;
          } else if (ay > y1) {
            const f = (y1 - ay) / dySeg;
            ax += f * (bx - ax);
            ay = y1;
          }
          const dyRem = by - ay;
          if (dyRem > 1e-6 || dyRem < -1e-6) {
            if (by < y0) {
              const f = (y0 - ay) / dyRem;
              bx = ax + f * (bx - ax);
              by = y0;
            } else if (by > y1) {
              const f = (y1 - ay) / dyRem;
              bx = ax + f * (bx - ax);
              by = y1;
            }
          }
        }

        const dax = ax - gx;
        const day = ay - gy;
        const dbx = bx - gx;
        const dby = by - gy;
        let drAx = dax;
        let drAy = day;
        let drBx = dbx;
        let drBy = dby;
        if (rot === 1) {
          drAx = -day;
          drAy = dax;
          drBx = -dby;
          drBy = dbx;
        } else if (rot === 2) {
          drAx = -dax;
          drAy = -day;
          drBx = -dbx;
          drBy = -dby;
        } else if (rot === 3) {
          drAx = day;
          drAy = -dax;
          drBx = dby;
          drBy = -dbx;
        }
        const pAx = sx + (drAx - drAy) * hw;
        const pAy = sy + (drAx + drAy) * hh;
        const pBx = sx + (drBx - drBy) * hw;
        const pBy = sy + (drBx + drBy) * hh;

        if (primaryOutB) {
          primaryOutA.push(pAx, pAy + troughShiftY, pBx, pBy + troughShiftY);
          primaryOutB.push(pAx, pAy + crestShiftY, pBx, pBy + crestShiftY);
        } else {
          primaryOutA.push(pAx, pAy, pBx, pBy);
        }
      }
    }
  };

  const isLandAt = (gx: number, gy: number): boolean => {
    if (gx < 0 || gy < 0 || gx >= mapW || gy >= mapH) return false;
    return tilesArr[gy * mapW + gx].biome !== 'water';
  };

  for (let i = 0; i < waterEntries.length; i++) {
    const { tile, sx, sy } = waterEntries[i];
    const gx = tile.x;
    const gy = tile.y;

    // 1. Primary rolling ocean swells (trough + sunlit crest in single math pass)
    emitWave(sx, sy, gx, gy, -0.58, 1.15, t * 0.42, 0.11, 2.15, 1.15, 1.9, troughSegs, crestSegs);

    // 2. Finer intersecting surface capillary ripples (zoomed-in high/balanced only)
    if (drawSecondary) {
      emitWave(sx, sy, gx, gy, 0.48, 1.38, -t * 0.28, 0.08, 2.45, 1.45, 1.4, rippleSegs, null);
    }

    // 3. Gentle animated coastal surf lapping against adjacent shorelines
    if (z >= 0.42) {
      const addSurf = (dx0: number, dy0: number, dx1: number, dy1: number, inDx: number, inDy: number) => {
        const w0 = 0.08 + 0.04 * Math.sin(t * 2.1 + (gx + dx0) * 1.1 + (gy + dy0) * 0.9);
        const w1 = 0.08 + 0.04 * Math.sin(t * 2.1 + (gx + dx1) * 1.1 + (gy + dy1) * 0.9);
        const p0 = worldDeltaToIso(sx, sy, dx0 + inDx * w0, dy0 + inDy * w0, rot, hw, hh);
        const p1 = worldDeltaToIso(sx, sy, dx1 + inDx * w1, dy1 + inDy * w1, rot, hw, hh);
        surfSegs.push(p0.x, p0.y, p1.x, p1.y);
      };
      if (isLandAt(gx, gy - 1)) addSurf(-0.5, -0.5, 0.5, -0.5, 0, 1);
      if (isLandAt(gx + 1, gy)) addSurf(0.5, -0.5, 0.5, 0.5, -1, 0);
      if (isLandAt(gx, gy + 1)) addSurf(0.5, 0.5, -0.5, 0.5, 0, -1);
      if (isLandAt(gx - 1, gy)) addSurf(-0.5, 0.5, -0.5, -0.5, 1, 0);
    }
  }

  const strokeBatched = (
    targetCtx: CanvasRenderingContext2D,
    segs: number[],
    strokeStyle: string,
    widthPx: number
  ) => {
    if (segs.length === 0) return;
    targetCtx.beginPath();
    for (let i = 0; i < segs.length; i += 4) {
      targetCtx.moveTo(segs[i], segs[i + 1]);
      targetCtx.lineTo(segs[i + 2], segs[i + 3]);
    }
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = Math.max(0.7, widthPx * z);
    targetCtx.stroke();
  };

  const drawWaveStrokes = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    strokeBatched(targetCtx, troughSegs, 'rgba(12, 38, 66, 0.24)', 3.6);
    strokeBatched(targetCtx, crestSegs, 'rgba(176, 228, 250, 0.34)', 1.25);
    strokeBatched(targetCtx, rippleSegs, 'rgba(195, 238, 255, 0.18)', 0.85);
    strokeBatched(targetCtx, surfSegs, 'rgba(222, 245, 255, 0.36)', 1.35);
    targetCtx.lineCap = 'butt';
    targetCtx.lineJoin = 'miter';
  };

  if (landOccluders.length > 0 && typeof document !== 'undefined') {
    if (!waterWaveMaskCanvas) {
      waterWaveMaskCanvas = document.createElement('canvas');
    }
    const dpr = Math.max(0.5, Math.min(2, ctx.getTransform().a || 1));
    const reqW = Math.max(1, Math.ceil(boxW * dpr));
    const reqH = Math.max(1, Math.ceil(boxH * dpr));
    if (waterWaveMaskCanvas.width < reqW) waterWaveMaskCanvas.width = reqW;
    if (waterWaveMaskCanvas.height < reqH) waterWaveMaskCanvas.height = reqH;

    const wctx = waterWaveMaskCanvas.getContext('2d');
    if (wctx) {
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wctx.globalCompositeOperation = 'source-over';
      wctx.clearRect(0, 0, boxW, boxH);
      wctx.save();
      wctx.translate(-left, -top);

      drawWaveStrokes(wctx);

      // Punch out coastal/nearby non-water tiles so waves never overlap land
      wctx.globalCompositeOperation = 'destination-out';
      wctx.fillStyle = '#000000';
      wctx.beginPath();
      for (let i = 0; i < landOccluders.length; i++) {
        const { tile: lt, sx: lsx, sy: lsy } = landOccluders[i];
        if (lt.elevation > 0) {
          const cliffH = (lt.elevation * ELEV_STEP + 6) * z;
          const skirt = Math.min(cliffH, 16 * z);
          wctx.moveTo(lsx, lsy - hh);
          wctx.lineTo(lsx + hw, lsy);
          wctx.lineTo(lsx + hw, lsy + skirt);
          wctx.lineTo(lsx, lsy + hh + skirt);
          wctx.lineTo(lsx - hw, lsy + skirt);
          wctx.lineTo(lsx - hw, lsy);
        } else {
          wctx.moveTo(lsx, lsy - hh);
          wctx.lineTo(lsx + hw, lsy);
          wctx.lineTo(lsx, lsy + hh);
          wctx.lineTo(lsx - hw, lsy);
        }
        wctx.closePath();
      }
      wctx.fill();

      wctx.restore();
      wctx.globalCompositeOperation = 'source-over';
      waveFrame={world:state,key:maskKey,w:boxW,h:boxH,dpr,x:left,y:top};
      ctx.drawImage(waterWaveMaskCanvas, 0, 0, boxW * dpr, boxH * dpr, left, top, boxW, boxH);
      return;
    }
  }

  drawWaveStrokes(ctx);
}

const BELT_DIR_DX = [0, 1, 0, -1];
const BELT_DIR_DY = [-1, 0, 1, 0];

const EDGE_MID_VEC: Record<Direction, [number, number]> = {
  0: [TILE_W * 0.25, -TILE_H * 0.25],
  1: [TILE_W * 0.25, TILE_H * 0.25],
  2: [-TILE_W * 0.25, TILE_H * 0.25],
  3: [-TILE_W * 0.25, -TILE_H * 0.25],
};

interface CachedSpriteEntry {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  cacheZ: number;
}

const MAX_ITEM_SPRITES = 256;
const itemSpriteCache = new Map<string, CachedSpriteEntry>();

function drawBeltItemRaw(
  ctx: CanvasRenderingContext2D,
  ix: number,
  iy: number,
  z: number,
  itemId: keyof typeof ITEMS,
  showShadows: boolean
): void {
  const def = ITEMS[itemId];
  if (!def) return;
  const r = 4.4 * z;

  // Contact shadow on rubber belt
  if (showShadows) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(ix + 0.8 * z, iy + 2.2 * z, r * 0.95, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#141920';
  ctx.lineWidth = Math.max(0.8, 1 * z);

  if (drawCargo(ctx, ix, iy, z, def)) return;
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

function drawBeltItemVisual(
  ctx: CanvasRenderingContext2D,
  ix: number,
  iy: number,
  z: number,
  itemId: keyof typeof ITEMS
): void {
  const def = ITEMS[itemId];
  if (!def) return;
  const fx = getRenderEffectsConfig();
  if (!fx.showBuildingDetails || fx.quality === 'performance' || fx.quality === 'ultra_low' || z < 0.55) {
    const r = 4.4 * z;
    const halfW = r * 0.85;
    ctx.fillStyle = def.color;
    ctx.fillRect(ix - halfW, iy - halfW * 0.85, halfW * 2, halfW * 1.6);
    if (z >= 0.48 && fx.quality !== 'ultra_low') {
      ctx.fillStyle = def.accentColor;
      ctx.fillRect(ix - halfW * 0.55, iy - halfW * 0.5, halfW * 1.1, halfW * 0.55);
    }
    return;
  }

  if (typeof document !== 'undefined') {
    const cacheZ = z > 1.55 ? 2.0 : 1.5;
    const key = `${String(itemId)}|${fx.showShadows ? 1 : 0}|${cacheZ}`;
    let entry = itemSpriteCache.get(key);
    if (entry) {
      itemSpriteCache.delete(key);
      itemSpriteCache.set(key, entry);
    } else {
      const logicalW = 18;
      const logicalH = 18;
      const ax = 9 * cacheZ;
      const ay = 10 * cacheZ;
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(logicalW * cacheZ);
      canvas.height = Math.ceil(logicalH * cacheZ);
      const sctx = canvas.getContext('2d');
      if (sctx) {
        drawBeltItemRaw(sctx, ax, ay, cacheZ, itemId, fx.showShadows);
        entry = { canvas, anchorX: ax, anchorY: ay, cacheZ };
        itemSpriteCache.set(key, entry);
        if (itemSpriteCache.size > MAX_ITEM_SPRITES) {
          const oldest = itemSpriteCache.keys().next().value;
          if (oldest) itemSpriteCache.delete(oldest);
        }
      }
    }
    if (entry) {
      const scale = z / entry.cacheZ;
      ctx.drawImage(
        entry.canvas,
        ix - entry.anchorX * scale,
        iy - entry.anchorY * scale,
        entry.canvas.width * scale,
        entry.canvas.height * scale
      );
      return;
    }
  }

  drawBeltItemRaw(ctx, ix, iy, z, itemId, fx.showShadows);
}

const MAX_BELT_SPRITES = 280;
const beltSpriteCache = new Map<string, CachedSpriteEntry>();

const BELT_SPRITE_W = 128;
const BELT_SPRITE_H = 96;
const BELT_ANCHOR_X = 64;
const BELT_ANCHOR_Y = 54;

function blitCachedSprite(
  ctx: CanvasRenderingContext2D,
  entry: CachedSpriteEntry,
  sx: number,
  sy: number,
  z: number
): void {
  const scale = z / entry.cacheZ;
  ctx.drawImage(
    entry.canvas,
    sx - entry.anchorX * scale,
    sy - entry.anchorY * scale,
    entry.canvas.width * scale,
    entry.canvas.height * scale
  );
}

function getOrCreateBeltSprite(
  key: string,
  cacheZ: number,
  drawFn: (sctx: CanvasRenderingContext2D, ax: number, ay: number, cz: number) => void
): CachedSpriteEntry | null {
  if (typeof document === 'undefined') return null;
  let entry = beltSpriteCache.get(key);
  if (entry) {
    beltSpriteCache.delete(key);
    beltSpriteCache.set(key, entry);
    return entry;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(BELT_SPRITE_W * cacheZ);
  canvas.height = Math.ceil(BELT_SPRITE_H * cacheZ);
  const sctx = canvas.getContext('2d');
  if (!sctx) return null;
  const ax = BELT_ANCHOR_X * cacheZ;
  const ay = BELT_ANCHOR_Y * cacheZ;
  drawFn(sctx, ax, ay, cacheZ);
  entry = { canvas, anchorX: ax, anchorY: ay, cacheZ };
  beltSpriteCache.set(key, entry);
  if (beltSpriteCache.size > MAX_BELT_SPRITES) {
    const oldest = beltSpriteCache.keys().next().value;
    if (oldest) beltSpriteCache.delete(oldest);
  }
  return entry;
}

function drawRampBaseRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  dispDir: Direction,
  isBridgeRamp: boolean,
  rampDir: 'up' | 'down',
  blocked: boolean,
  showShadows: boolean
): void {
  const perpDir = ((dispDir + 1) % 4) as Direction;
  const [fx0, fy0] = EDGE_MID_VEC[dispDir];
  const [px0, py0] = EDGE_MID_VEC[perpDir];
  const fx = fx0 * z;
  const fy = fy0 * z;
  const px = px0 * z;
  const py = py0 * z;
  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const lowLift = (isBridgeRamp ? 5.2 : -3.2) * z;
  const highLift = (isBridgeRamp ? 13.5 : 5.2) * z;
  const uStart = -0.96;
  const uEnd = 0.96;
  const liftAt = (u: number) => {
    const t = (u - uStart) / (uEnd - uStart);
    return rampDir === 'up' ? lowLift + (highLift - lowLift) * t : highLift + (lowLift - highLift) * t;
  };
  const ptRamp = (u: number, v: number, extraY = 0): [number, number] => [
    sx + u * fx + v * px,
    sy - liftAt(u) + u * fy + v * py + extraY,
  ];

  if (!isBridgeRamp) {
    const subSide = rampDir === 'down' ? 1 : -1;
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
    if (showShadows) {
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
    }

    const highU = rampDir === 'up' ? 0.72 : -0.72;
    ctx.strokeStyle = '#2B333C';
    ctx.lineWidth = Math.max(1.6, 2.3 * z);
    ctx.beginPath();
    for (const lv of [-railHalfW * 0.9, railHalfW * 0.9]) {
      const [topX, topY] = ptRamp(highU, lv, 1.5 * z);
      const botY = sy + highU * fy + lv * py + 1.5 * z;
      ctx.moveTo(topX, topY);
      ctx.lineTo(topX, botY);
    }
    ctx.stroke();
  }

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

  if (blocked) {
    const [jlx, jly] = ptRamp(uEnd - 0.1, -trackHalfW * 0.9);
    const [jrx, jry] = ptRamp(uEnd - 0.1, trackHalfW * 0.9);
    ctx.strokeStyle = '#101419';
    ctx.lineWidth = Math.max(3, 4.2 * z);
    ctx.beginPath();
    ctx.moveTo(jlx, jly);
    ctx.lineTo(jrx, jry);
    ctx.stroke();
    ctx.strokeStyle = '#FF6B6B';
    ctx.lineWidth = Math.max(1.6, 2.4 * z);
    ctx.stroke();
  }

  if (isBridgeRamp) {
    ctx.strokeStyle = '#86B88A';
    ctx.lineWidth = Math.max(1.0, 1.4 * z);
    ctx.beginPath();
    for (const side of [-railHalfW, railHalfW]) {
      const [g0x, g0y] = ptRamp(uStart, side, -3.5 * z);
      const [g1x, g1y] = ptRamp(uEnd, side, -3.5 * z);
      ctx.moveTo(g0x, g0y);
      ctx.lineTo(g1x, g1y);
    }
    ctx.stroke();
  }
}

function drawCurveBeltBaseRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  dispDir: Direction,
  cornerSide: -1 | 1,
  endT: number,
  steps: number,
  isBridge: boolean,
  isSubCutaway: boolean,
  hasFwdConn: boolean,
  blocked: boolean,
  showShadows: boolean,
  withLegs: boolean,
  withRivets: boolean
): void {
  const perpDir = ((dispDir + 1) % 4) as Direction;
  const [fx0, fy0] = EDGE_MID_VEC[dispDir];
  const [px0, py0] = EDGE_MID_VEC[perpDir];
  const fx = fx0 * z;
  const fy = fy0 * z;
  const px = px0 * z;
  const py = py0 * z;
  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const deckLift = isBridge ? 13.5 * z : isSubCutaway ? -2.0 * z : 5.2 * z;
  const dyDeck = sy - deckLift;

  const railLeftTop = isSubCutaway ? '#476882' : '#5A6673';
  const railLeftEdge = isSubCutaway ? '#7DA4C4' : '#7E8C9A';
  const railRightTop = isSubCutaway ? '#365066' : '#4B5662';
  const railRightEdge = isSubCutaway ? '#5882A3' : '#262E37';

  const arcPt = (t: number, r: number, extraY = 0): [number, number] => {
    const ang = t * (Math.PI / 2);
    const u = 1 - r * Math.cos(ang);
    const v = cornerSide * (1 - r * Math.sin(ang));
    return [sx + u * fx + v * px, dyDeck + u * fy + v * py + extraY];
  };

  const traceArcBand = (rA: number, rB: number, extraY = 0) => {
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const t = (s / steps) * endT;
      const [x, y] = arcPt(t, rA, extraY);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let s = steps; s >= 0; s--) {
      const t = (s / steps) * endT;
      const [x, y] = arcPt(t, rB, extraY);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  if (!isSubCutaway) {
    if (showShadows) {
      ctx.fillStyle = 'rgba(8, 11, 15, 0.28)';
      traceArcBand(1 - railHalfW, 1 + railHalfW, deckLift + 1.5 * z);
      ctx.fill();
    }

    if (withLegs) {
      const legTs = [0.24, endT * 0.76];
      for (const lt of legTs) {
        const [inTopX, inTopY] = arcPt(lt, 1 - railHalfW * 0.92, 1.5 * z);
        const [outTopX, outTopY] = arcPt(lt, 1 + railHalfW * 0.92, 1.5 * z);
        const inBotY = inTopY + deckLift - 1 * z;
        const outBotY = outTopY + deckLift - 1 * z;

        for (const [topX, topY, botY] of [
          [inTopX, inTopY, inBotY],
          [outTopX, outTopY, outBotY],
        ] as const) {
          ctx.strokeStyle = isBridge ? '#2B333C' : '#252C34';
          ctx.lineWidth = Math.max(1.4, (isBridge ? 2.4 : 2.2) * z);
          ctx.beginPath();
          ctx.moveTo(topX, topY);
          ctx.lineTo(topX, botY);
          ctx.stroke();
          ctx.fillStyle = '#3C4652';
          ctx.fillRect(topX - 1.4 * z, botY - 0.8 * z, 2.8 * z, 1.4 * z);
        }

        if (isBridge) {
          ctx.strokeStyle = '#2B333C';
          ctx.lineWidth = Math.max(1.1, 1.6 * z);
          ctx.beginPath();
          ctx.moveTo(inTopX, inTopY + 2 * z);
          ctx.lineTo(outTopX, outBotY - 1 * z);
          ctx.moveTo(outTopX, outTopY + 2 * z);
          ctx.lineTo(inTopX, inBotY - 1 * z);
          ctx.stroke();
        }
      }
    }

    const skirtH = 3.2 * z;
    const skirtQuads: Array<{
      midY: number;
      ax: number;
      ay: number;
      bx: number;
      by: number;
      col: string;
    }> = [];
    for (const rEdge of [1 + railHalfW, 1 - railHalfW]) {
      for (let s = 0; s < steps; s++) {
        const t0 = (s / steps) * endT;
        const t1 = ((s + 1) / steps) * endT;
        const tMid = (t0 + t1) * 0.5;
        const [ax, ay] = arcPt(t0, rEdge);
        const [bx, by] = arcPt(t1, rEdge);
        const [, edgeMidY] = arcPt(tMid, rEdge);
        const [, centerMidY] = arcPt(tMid, 1.0);
        if (edgeMidY >= centerMidY - 0.1 * z) {
          skirtQuads.push({
            midY: edgeMidY,
            ax,
            ay,
            bx,
            by,
            col: (bx - ax) * (by - ay) >= 0 ? '#2C343D' : '#38424E',
          });
        }
      }
    }
    skirtQuads.sort((q1, q2) => q1.midY - q2.midY);
    for (const q of skirtQuads) {
      ctx.fillStyle = q.col;
      ctx.beginPath();
      ctx.moveTo(q.ax, q.ay);
      ctx.lineTo(q.bx, q.by);
      ctx.lineTo(q.bx, q.by + skirtH);
      ctx.lineTo(q.ax, q.ay + skirtH);
      ctx.closePath();
      ctx.fill();
    }
  }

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
    for (let s = 0; s <= steps; s++) {
      const [x, y] = arcPt((s / steps) * endT, rOuterEdge);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (withRivets && !isSubCutaway) {
      ctx.fillStyle = '#9AA7B4';
      const rMid = (rA + rB) * 0.5;
      ctx.beginPath();
      for (const rt of [0.22 * endT, 0.5 * endT, 0.78 * endT]) {
        const [rx, ry] = arcPt(rt, rMid);
        ctx.moveTo(rx + 0.8 * z, ry);
        ctx.arc(rx, ry, 0.8 * z, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  };
  const vNegIsInner = cornerSide === -1;
  drawCurvedRail(
    1 + trackHalfW,
    1 + railHalfW,
    1 + railHalfW,
    vNegIsInner ? railRightTop : railLeftTop,
    vNegIsInner ? railRightEdge : railLeftEdge
  );
  drawCurvedRail(
    1 - railHalfW,
    1 - trackHalfW,
    1 - railHalfW,
    vNegIsInner ? railLeftTop : railRightTop,
    vNegIsInner ? railLeftEdge : railRightEdge
  );

  ctx.fillStyle = blocked ? '#5B2828' : isSubCutaway ? '#131E29' : '#1E232A';
  traceArcBand(1 - trackHalfW, 1 + trackHalfW);
  ctx.fill();

  ctx.strokeStyle = blocked
    ? '#E85D5D'
    : isSubCutaway
    ? 'rgba(125, 164, 196, 0.55)'
    : 'rgba(10, 14, 18, 0.65)';
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  for (const rEdge of [1 - trackHalfW, 1 + trackHalfW]) {
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const [x, y] = arcPt((s / steps) * endT, rEdge);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  if (blocked) {
    const [jlx, jly] = arcPt(Math.max(0.1, endT - 0.06), 1 - trackHalfW * 0.92);
    const [jrx, jry] = arcPt(Math.max(0.1, endT - 0.06), 1 + trackHalfW * 0.92);
    ctx.strokeStyle = '#101419';
    ctx.lineWidth = Math.max(3, 4.2 * z);
    ctx.beginPath();
    ctx.moveTo(jlx, jly);
    ctx.lineTo(jrx, jry);
    ctx.stroke();
    ctx.strokeStyle = '#FF6B6B';
    ctx.lineWidth = Math.max(1.6, 2.4 * z);
    ctx.stroke();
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

  if (isBridge) {
    ctx.strokeStyle = '#86B88A';
    ctx.lineWidth = Math.max(1.0, 1.4 * z);
    for (const rRail of [1 - railHalfW, 1 + railHalfW]) {
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const [gx, gy] = arcPt((s / steps) * endT, rRail, -4 * z);
        if (s === 0) ctx.moveTo(gx, gy);
        else ctx.lineTo(gx, gy);
      }
      ctx.stroke();
      ctx.beginPath();
      for (const postT of [0.06, 0.5 * endT, Math.max(0.1, endT - 0.06)]) {
        const [bx, by] = arcPt(postT, rRail, 0);
        const [tx, ty] = arcPt(postT, rRail, -4 * z);
        ctx.moveTo(bx, by);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
    }
  }
}

function drawStraightBeltBaseRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  dispDir: Direction,
  isBridge: boolean,
  isSubCutaway: boolean,
  isBoxJunction: boolean,
  hasFwdConn: boolean,
  hasBackConn: boolean,
  leftSpan: number,
  rightSpan: number,
  blocked: boolean,
  showShadows: boolean,
  withSkirts: boolean,
  withLegs: boolean,
  withRivets: boolean
): void {
  const perpDir = ((dispDir + 1) % 4) as Direction;
  const [fx0, fy0] = EDGE_MID_VEC[dispDir];
  const [px0, py0] = EDGE_MID_VEC[perpDir];
  const fx = fx0 * z;
  const fy = fy0 * z;
  const px = px0 * z;
  const py = py0 * z;
  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const deckLift = isBridge ? 13.5 * z : isSubCutaway ? -2.0 * z : 5.2 * z;
  const dyDeck = sy - deckLift;
  const startLen = hasBackConn ? -1.0 : isBoxJunction ? -0.76 : -0.84;
  const endLen = hasFwdConn ? 1.0 : isBoxJunction ? 0.76 : 0.84;

  const pt = (u: number, v: number, extraY = 0): [number, number] => [
    sx + u * fx + v * px,
    dyDeck + u * fy + v * py + extraY,
  ];

  const railLeftTop = isSubCutaway ? '#476882' : '#5A6673';
  const railLeftEdge = isSubCutaway ? '#7DA4C4' : '#7E8C9A';
  const railRightTop = isSubCutaway ? '#365066' : '#4B5662';
  const railRightEdge = isSubCutaway ? '#5882A3' : '#262E37';

  if (!isSubCutaway) {
    if (showShadows) {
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
    }

    if (withLegs) {
      const legAnchors: [number, number][] = [
        [startLen * 0.72, -railHalfW * 0.92],
        [startLen * 0.72, railHalfW * 0.92],
        [endLen * 0.72, -railHalfW * 0.92],
        [endLen * 0.72, railHalfW * 0.92],
      ];
      ctx.strokeStyle = '#252C34';
      ctx.lineWidth = Math.max(1.4, 2.2 * z);
      ctx.beginPath();
      for (const [lu, lv] of legAnchors) {
        const [topX, topY] = pt(lu, lv, 1.5 * z);
        const botY = topY + deckLift - 1 * z;
        ctx.moveTo(topX, topY);
        ctx.lineTo(topX, botY);
      }
      ctx.stroke();

      ctx.fillStyle = '#3C4652';
      for (const [lu, lv] of legAnchors) {
        const [topX, topY] = pt(lu, lv, 1.5 * z);
        const botY = topY + deckLift - 1 * z;
        ctx.fillRect(topX - 1.4 * z, botY - 0.8 * z, 2.8 * z, 1.4 * z);
      }
    }
  }

  const drawPerpBranchStatic = (sideSign: -1 | 1, span: number) => {
    const u0 = -trackHalfW;
    const u1 = trackHalfW;
    const uR0 = -railHalfW;
    const uR1 = railHalfW;
    const vInner = sideSign * 0.25;
    const vOuter = sideSign * span;

    for (const [ra, rb, col] of [
      [uR0, u0, isSubCutaway ? '#476882' : '#5A6673'],
      [u1, uR1, isSubCutaway ? '#365066' : '#4B5662'],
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

    const [b0x, b0y] = pt(u0, vOuter);
    const [b1x, b1y] = pt(u1, vOuter);
    const [b2x, b2y] = pt(u1, vInner);
    const [b3x, b3y] = pt(u0, vInner);
    ctx.fillStyle = blocked ? '#5B2828' : isSubCutaway ? '#131E29' : '#1E232A';
    ctx.beginPath();
    ctx.moveTo(b0x, b0y);
    ctx.lineTo(b1x, b1y);
    ctx.lineTo(b2x, b2y);
    ctx.lineTo(b3x, b3y);
    ctx.closePath();
    ctx.fill();
  };

  if (leftSpan > 0) drawPerpBranchStatic(-1, leftSpan);
  if (rightSpan > 0) drawPerpBranchStatic(1, rightSpan);

  if (!isSubCutaway && withSkirts) {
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
    if (fy + py > 0 || py > 0) drawSkirtQuad(startLen, railHalfW, endLen, railHalfW, '#2C343D');
    if (fy - py > 0 || -py > 0) drawSkirtQuad(startLen, -railHalfW, endLen, -railHalfW, '#38424E');
    if (!hasFwdConn && fy > 0) drawSkirtQuad(endLen, -railHalfW, endLen, railHalfW, '#252C34');
    if (!hasBackConn && fy < 0) drawSkirtQuad(startLen, -railHalfW, startLen, railHalfW, '#252C34');
  }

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

    if (withRivets && !isSubCutaway) {
      ctx.fillStyle = '#9AA7B4';
      const vMid = (vInner + vOuter) * 0.5;
      ctx.beginPath();
      for (const ru of [-0.55, 0, 0.55]) {
        if (ru < startLen + 0.1 || ru > endLen - 0.1) continue;
        const [rx, ry] = pt(ru, vMid);
        ctx.moveTo(rx + 0.8 * z, ry);
        ctx.arc(rx, ry, 0.8 * z, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  };
  drawRail(-trackHalfW, -railHalfW, railLeftTop, railLeftEdge);
  drawRail(trackHalfW, railHalfW, railRightTop, railRightEdge);

  const [t0x, t0y] = pt(startLen, -trackHalfW);
  const [t1x, t1y] = pt(endLen, -trackHalfW);
  const [t2x, t2y] = pt(endLen, trackHalfW);
  const [t3x, t3y] = pt(startLen, trackHalfW);
  ctx.fillStyle = blocked ? '#5B2828' : isSubCutaway ? '#131E29' : '#1E232A';
  ctx.beginPath();
  ctx.moveTo(t0x, t0y);
  ctx.lineTo(t1x, t1y);
  ctx.lineTo(t2x, t2y);
  ctx.lineTo(t3x, t3y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = blocked
    ? '#E85D5D'
    : isSubCutaway
    ? 'rgba(125, 164, 196, 0.55)'
    : 'rgba(10, 14, 18, 0.65)';
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  ctx.beginPath();
  ctx.moveTo(t0x, t0y);
  ctx.lineTo(t1x, t1y);
  ctx.moveTo(t3x, t3y);
  ctx.lineTo(t2x, t2y);
  ctx.stroke();

  if (blocked) {
    const [jlx, jly] = pt(endLen - 0.08, -trackHalfW * 0.9);
    const [jrx, jry] = pt(endLen - 0.08, trackHalfW * 0.9);
    ctx.strokeStyle = '#101419';
    ctx.lineWidth = Math.max(3, 4.2 * z);
    ctx.beginPath();
    ctx.moveTo(jlx, jly);
    ctx.lineTo(jrx, jry);
    ctx.stroke();
    ctx.strokeStyle = '#FF6B6B';
    ctx.lineWidth = Math.max(1.6, 2.4 * z);
    ctx.stroke();
  }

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
  }
}

function drawBoxJunctionHousingRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  dispDir: Direction,
  isSplitterOrFilter: boolean,
  hasFwdConn: boolean,
  hasBackConn: boolean,
  leftConn: boolean,
  rightConn: boolean,
  blocked: boolean,
  filterItemColor: string | null,
  withCornerBolts: boolean
): void {
  const perpDir = ((dispDir + 1) % 4) as Direction;
  const [fx0, fy0] = EDGE_MID_VEC[dispDir];
  const [px0, py0] = EDGE_MID_VEC[perpDir];
  const fx = fx0 * z;
  const fy = fy0 * z;
  const px = px0 * z;
  const py = py0 * z;
  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const boxSize = 0.78;
  const boxH = 14;
  const boxBaseY = sy + 1.0 * z;
  const S = 0.86 * boxSize;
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
    return f.sign === -1 ? leftConn : rightConn;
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

    drawQuad(
      [
        facePt(f, 0.005, -tInner, holeH),
        facePt(f, 0.005, tInner, holeH),
        facePt(f, 0.005, tInner, 1.8),
        facePt(f, 0.005, -tInner, 1.8),
      ],
      '#090C11'
    );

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

  for (const f of faces) {
    if (f.screenY <= 0) drawBackPortal(f);
  }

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

  for (const f of faces) {
    if (f.screenY > 0) drawFrontPortal(f);
  }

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
    if (withCornerBolts) {
      const [bx, by] = ptBox(su * (S - 0.05), sv * (S - 0.05), boxH + 0.7);
      ctx.fillStyle = '#86B88A';
      ctx.beginPath();
      ctx.arc(bx, by, 0.9 * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }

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
    drawArrowPoly([
      [-0.36, -0.05],
      [0.05, -0.05],
      [0.05, 0.05],
      [-0.36, 0.05],
    ]);
    drawArrowPoly([
      [-0.05, -0.22],
      [0.05, -0.22],
      [0.05, 0.22],
      [-0.05, 0.22],
    ]);
    drawArrowPoly([
      [0.02, -0.05],
      [0.17, -0.05],
      [0.17, -0.14],
      [0.37, 0],
      [0.17, 0.14],
      [0.17, 0.05],
      [0.02, 0.05],
    ]);
    drawArrowPoly([
      [-0.05, -0.17],
      [-0.14, -0.17],
      [0, -0.37],
      [0.14, -0.17],
      [0.05, -0.17],
    ]);
    drawArrowPoly([
      [-0.05, 0.17],
      [-0.14, 0.17],
      [0, 0.37],
      [0.14, 0.17],
      [0.05, 0.17],
    ]);

    if (filterItemColor) {
      const [fxCenter, fyCenter] = ptBox(0, 0, boxH + 0.5);
      ctx.fillStyle = filterItemColor;
      ctx.beginPath();
      ctx.arc(fxCenter, fyCenter, 2.0 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#151B22';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.stroke();
    }
  } else {
    drawArrowPoly([
      [-0.37, -0.05],
      [-0.02, -0.05],
      [-0.02, 0.05],
      [-0.37, 0.05],
    ]);
    drawArrowPoly([
      [-0.18, -0.37],
      [-0.09, -0.37],
      [-0.09, 0.0],
      [-0.18, 0.0],
    ]);
    drawArrowPoly([
      [-0.18, 0.0],
      [-0.09, 0.0],
      [-0.09, 0.37],
      [-0.18, 0.37],
    ]);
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
  const isBridge = b.defId === 'belt_bridge';
  const isUndergroundBelt =
    b.defId === 'underground_belt' &&
    (undergroundCutaway || isGhost || !!getTile(state, b.x, b.y)?.undergroundBeltId);
  const isBridgeRamp = b.defId === 'bridge_ramp';
  const isUndergroundRamp = b.defId === 'underground_ramp';
  const isSplitterOrFilter = b.defId === 'splitter' || b.defId === 'filter_belt';

  const fixedCurveSide: -1 | 1 | 0 =
    b.defId === 'conveyor_belt_ltr'
      ? -1
      : b.defId === 'conveyor_belt_rtl'
      ? 1
      : 0;
  const topo = isGhost ? null : getBeltTopology(state, b);
  const hasFwdConn = topo ? topo.hasFwdConn : false;
  const hasBackConn = topo ? topo.hasBackConn : false;
  const hasLeftFeed = topo ? topo.hasLeftBeltFeed : false;
  const hasRightFeed = topo ? topo.hasRightBeltFeed : false;
  const hasLeftOut = topo ? topo.hasLeftOut : false;
  const hasRightOut = topo ? topo.hasRightOut : false;
  const isCorner = fixedCurveSide !== 0 || (topo ? topo.isCurve : false);
  const curveSide: -1 | 1 =
    fixedCurveSide !== 0
      ? fixedCurveSide
      : topo && topo.curveSide !== 0
      ? topo.curveSide
      : -1;

  const fxCfg = getRenderEffectsConfig();
  const showDetails = fxCfg.showBuildingDetails && fxCfg.quality !== 'performance' && fxCfg.quality !== 'ultra_low';
  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const blocked = b.status === 'blocked' && showBottlenecks;
  const beltSpeed = (BUILDINGS[b.defId]?.beltSpeed || 1.4) * (isCorner ? 4 / Math.PI : 1);
  const scrollPhase = b.status !== 'running' || !fxCfg.showAnimatedMachinery ? 0 : (state.simTimeSec * beltSpeed * 4) % 2;
  const cleatStep = z < 0.58 || fxCfg.quality === 'ultra_low' ? 2 : 1;
  const accentCol =
    b.defId === 'underground_belt' || isUndergroundRamp
      ? '#7DA4C4'
      : isBridge || isBridgeRamp
      ? '#86B88A'
      : blocked
      ? palette.red
      : b.beltItems.length >= 3 ? palette.orange : palette.amber;

  const cacheZ = z > 1.55 ? 2.0 : z < 0.75 ? 1.0 : 1.5;
  const withSkirts = z >= 0.5 && fxCfg.quality !== 'ultra_low';
  const withLegs = z >= 0.55 && fxCfg.quality !== 'ultra_low';
  const withCornerBolts = z >= 0.65;
  const withRivets = z >= 0.8 && showDetails;

  const pushClippedChevron = (
    projFn: (u: number, v: number) => [number, number],
    uCenter: number,
    halfW: number,
    uMin: number,
    uMax: number,
    tipOff = 0.08,
    legOff = 0.13
  ): boolean => {
    const uLeg = uCenter - legOff;
    const uTip = uCenter + tipOff;
    if (uTip <= uMin || uLeg >= uMax) return false;
    const du = uTip - uLeg;
    const s0 = uLeg < uMin ? (uMin - uLeg) / du : 0;
    const s1 = uTip > uMax ? (uMax - uLeg) / du : 1;
    if (s0 >= s1) return false;
    const cu0 = uLeg + du * s0;
    const cu1 = uLeg + du * s1;
    const cv0 = halfW * (1 - s0);
    const cv1 = halfW * (1 - s1);
    const [x0L, y0L] = projFn(cu0, -cv0);
    const [x1L, y1L] = projFn(cu1, -cv1);
    const [x0R, y0R] = projFn(cu0, cv0);
    if (s1 >= 0.9999) {
      ctx.moveTo(x0L, y0L);
      ctx.lineTo(x1L, y1L);
      ctx.lineTo(x0R, y0R);
    } else {
      const [x1R, y1R] = projFn(cu1, cv1);
      ctx.moveTo(x0L, y0L);
      ctx.lineTo(x1L, y1L);
      ctx.moveTo(x1R, y1R);
      ctx.lineTo(x0R, y0R);
    }
    return true;
  };

  // --- DEDICATED SLOPED RAMP RENDERERS (Bridge Ramp & Underground Ramp) ---
  if (isBridgeRamp || isUndergroundRamp) {
    const rampDir = isBridgeRamp ? getBridgeRampDirection(state, b) : getUndergroundRampDirection(state, b);
    const lowLift = (isBridgeRamp ? 5.2 : -3.2) * z;
    const highLift = (isBridgeRamp ? 13.5 : 5.2) * z;
    const uStart = -0.96;
    const uEnd = 0.96;
    const liftAt = (u: number) => {
      const t = (u - uStart) / (uEnd - uStart);
      return rampDir === 'up' ? lowLift + (highLift - lowLift) * t : highLift + (lowLift - highLift) * t;
    };
    const ptRamp = (u: number, v: number, extraY = 0): [number, number] => [
      sx + u * fx + v * px,
      sy - liftAt(u) + u * fy + v * py + extraY,
    ];

    const rampKey = `ramp|${isBridgeRamp ? 'br' : 'ug'}|d${dispDir}|rd${rampDir}|blk${blocked ? 1 : 0}|sh${fxCfg.showShadows ? 1 : 0}|z${cacheZ}`;
    const rampSprite = getOrCreateBeltSprite(rampKey, cacheZ, (sctx, ax, ay, cz) => {
      drawRampBaseRaw(sctx, ax, ay, cz, dispDir, isBridgeRamp, rampDir, blocked, fxCfg.showShadows);
    });
    if (rampSprite) {
      blitCachedSprite(ctx, rampSprite, sx, sy, z);
    } else {
      drawRampBaseRaw(ctx, sx, sy, z, dispDir, isBridgeRamp, rampDir, blocked, fxCfg.showShadows);
    }

    // Batched scrolling slope chevrons continuous across connected ends
    const uMinRamp = hasBackConn ? uStart : uStart + 0.14;
    const uMaxRamp = hasFwdConn ? uEnd : uEnd - 0.12;
    ctx.lineWidth = Math.max(1.2, 1.8 * z);
    let hasDark = false;
    ctx.strokeStyle = '#38414C';
    ctx.beginPath();
    for (let k = -1; k <= 4; k += cleatStep) {
      if ((k & 1) === 0) continue;
      const uCenter = -1.0 + ((k + scrollPhase) / 4) * 2.0;
      if (pushClippedChevron(ptRamp, uCenter, trackHalfW * 0.78, uMinRamp, uMaxRamp)) {
        hasDark = true;
      }
    }
    if (hasDark) ctx.stroke();

    let hasAcc = false;
    ctx.strokeStyle = accentCol;
    ctx.beginPath();
    for (let k = -2; k <= 4; k += 2) {
      const uCenter = -1.0 + ((k + scrollPhase) / 4) * 2.0;
      if (pushClippedChevron(ptRamp, uCenter, trackHalfW * 0.78, uMinRamp, uMaxRamp)) {
        hasAcc = true;
      }
    }
    if (hasAcc) ctx.stroke();

    // Moving items along slope
    for (const item of b.beltItems) {
      const u = (item.progress - 0.5) * 1.92;
      const [ix, iy] = ptRamp(u, 0, -2.0 * z);
      drawBeltItemVisual(ctx, ix, iy, z, item.itemId);
    }

    if (isUndergroundRamp) {
      const portalU = rampDir === 'down' ? 0.16 : -0.16;
      const [plx, ply] = ptRamp(portalU, -railHalfW * 1.05, 1.5 * z);
      const [prx, pry] = ptRamp(portalU, railHalfW * 1.05, 1.5 * z);
      const archH = 10.5 * z;
      ctx.strokeStyle = '#5D6975';
      ctx.lineWidth = Math.max(2.6, 3.6 * z);
      ctx.beginPath();
      ctx.moveTo(plx, ply);
      ctx.lineTo(plx, ply - archH * 0.65);
      ctx.lineTo((plx + prx) * 0.5, (ply + pry) * 0.5 - archH);
      ctx.lineTo(prx, pry - archH * 0.65);
      ctx.lineTo(prx, pry);
      ctx.stroke();

      ctx.strokeStyle = rampDir === 'down' ? '#C49A57' : '#7DA4C4';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(plx, ply - archH * 0.65);
      ctx.lineTo((plx + prx) * 0.5, (ply + pry) * 0.5 - archH);
      ctx.lineTo(prx, pry - archH * 0.65);
      ctx.stroke();
    }
    return;
  }

  const isSubCutaway = isUndergroundBelt && undergroundCutaway;
  const deckLift = isBridge ? 13.5 * z : isSubCutaway ? -2.0 * z : 5.2 * z;
  const dyDeck = sy - deckLift;

  const isBoxJunction = isSplitterOrFilter;
  const startLen = hasBackConn ? -1.0 : isBoxJunction ? -0.76 : -0.84;
  const endLen = hasFwdConn ? 1.0 : isBoxJunction ? 0.76 : 0.84;

  const pt = (u: number, v: number, extraY = 0): [number, number] => [
    sx + u * fx + v * px,
    dyDeck + u * fy + v * py + extraY,
  ];

  if (isCorner) {
    const cornerSide: -1 | 1 = curveSide;
    const endT = hasFwdConn || (isGhost && fixedCurveSide !== 0) ? 1.0 : 0.88;
    const steps = !showDetails ? 5 : z < 0.65 ? 6 : z < 1.1 ? 9 : 11;

    const arcPt = (t: number, r: number, extraY = 0): [number, number] => {
      const ang = t * (Math.PI / 2);
      const u = 1 - r * Math.cos(ang);
      const v = cornerSide * (1 - r * Math.sin(ang));
      return pt(u, v, extraY);
    };

    const curveKey = `curve|${isBridge ? 'br' : isSubCutaway ? 'ug' : 'st'}|d${dispDir}|cs${cornerSide}|et${endT}|st${steps}|fc${hasFwdConn ? 1 : 0}|blk${blocked ? 1 : 0}|sh${fxCfg.showShadows ? 1 : 0}|lg${withLegs ? 1 : 0}|rv${withRivets ? 1 : 0}|z${cacheZ}`;
    const curveSprite = getOrCreateBeltSprite(curveKey, cacheZ, (sctx, ax, ay, cz) => {
      drawCurveBeltBaseRaw(
        sctx,
        ax,
        ay,
        cz,
        dispDir,
        cornerSide,
        endT,
        steps,
        isBridge,
        isSubCutaway,
        hasFwdConn,
        blocked,
        fxCfg.showShadows,
        withLegs,
        withRivets
      );
    });
    if (curveSprite) {
      blitCachedSprite(ctx, curveSprite, sx, sy, z);
    } else {
      drawCurveBeltBaseRaw(
        ctx,
        sx,
        sy,
        z,
        dispDir,
        cornerSide,
        endT,
        steps,
        isBridge,
        isSubCutaway,
        hasFwdConn,
        blocked,
        fxCfg.showShadows,
        withLegs,
        withRivets
      );
    }

    // Batched tangent-aligned scrolling directional chevrons seamlessly crossing entry/exit seams
    const rInCleat = 1 - trackHalfW * 0.84;
    const rOutCleat = 1 + trackHalfW * 0.84;
    const rInAcc = 1 - trackHalfW * 0.36;
    const rOutAcc = 1 + trackHalfW * 0.36;
    const tMinClip = topo?.hasInputBeltFeed || (isGhost && fixedCurveSide !== 0) ? 0.0 : 0.05;
    const tMaxClip = hasFwdConn ? endT : Math.max(0.12, endT - 0.05);

    const pushCurveClippedChevron = (tCenter: number, rIn: number, rOut: number, tTipOff: number, tLegOff: number): boolean => {
      const tLeg = tCenter - tLegOff;
      const tTip = tCenter + tTipOff;
      if (tTip <= tMinClip || tLeg >= tMaxClip) return false;
      const dt = tTip - tLeg;
      const s0 = tLeg < tMinClip ? (tMinClip - tLeg) / dt : 0;
      const s1 = tTip > tMaxClip ? (tMaxClip - tLeg) / dt : 1;
      if (s0 >= s1) return false;
      const ct0 = tLeg + dt * s0;
      const ct1 = tLeg + dt * s1;
      const [x0L, y0L] = arcPt(ct0, rIn + (1.0 - rIn) * s0);
      const [x1L, y1L] = arcPt(ct1, rIn + (1.0 - rIn) * s1);
      const [x0R, y0R] = arcPt(ct0, rOut + (1.0 - rOut) * s0);
      if (s1 >= 0.9999) {
        ctx.moveTo(x0L, y0L);
        ctx.lineTo(x1L, y1L);
        ctx.lineTo(x0R, y0R);
      } else {
        const [x1R, y1R] = arcPt(ct1, rOut + (1.0 - rOut) * s1);
        ctx.moveTo(x0L, y0L);
        ctx.lineTo(x1L, y1L);
        ctx.moveTo(x1R, y1R);
        ctx.lineTo(x0R, y0R);
      }
      return true;
    };

    ctx.strokeStyle = blocked ? '#8E4343' : '#38414C';
    ctx.lineWidth = Math.max(1.2, 2.1 * z);
    ctx.beginPath();
    let hasBaseCleat = false;
    for (let k = -1; k <= 4; k += cleatStep) {
      const tCenter = (k + scrollPhase) / 4;
      if (pushCurveClippedChevron(tCenter, rInCleat, rOutCleat, 0.055, 0.085)) {
        hasBaseCleat = true;
      }
    }
    if (hasBaseCleat) ctx.stroke();

    ctx.strokeStyle = accentCol;
    ctx.lineWidth = Math.max(1.1, 1.5 * z);
    ctx.beginPath();
    let hasAccCleat = false;
    for (let k = -2; k <= 4; k += 2) {
      const tCenter = (k + scrollPhase) / 4;
      if (pushCurveClippedChevron(tCenter, rInAcc, rOutAcc, 0.045, 0.065)) {
        hasAccCleat = true;
      }
    }
    if (hasAccCleat) ctx.stroke();

    for (const item of b.beltItems) {
      const t = Math.max(0, Math.min(1, item.progress)) * endT;
      const [ix, iy] = arcPt(t, 1.0, -2.0 * z);
      drawBeltItemVisual(ctx, ix, iy, z, item.itemId);
    }
    return;
  }

  const leftSpan = isSplitterOrFilter
    ? hasLeftOut
      ? 1.0
      : 0.74
    : hasLeftFeed
    ? 1.0
    : 0;
  const rightSpan = isSplitterOrFilter
    ? hasRightOut
      ? 1.0
      : 0.74
    : hasRightFeed
    ? 1.0
    : 0;

  // 1-5 & 7-8a: Cached static straight chassis sprite
  // The overview uses one shared frame per direction and tread position.
  // Cargo remains independent and follows the exact simulation coordinates.
  const overview = z < .78 && !isBoxJunction && !leftSpan && !rightSpan;
  const frame = Math.floor(scrollPhase * 8);
  const tread = overview ? `|${frame}|${accentCol}` : '';
  const strKey = `str|${isBridge ? 'br' : isSubCutaway ? 'ug' : 'st'}|d${dispDir}|f${hasFwdConn ? 1 : 0}|b${hasBackConn ? 1 : 0}|ls${leftSpan}|rs${rightSpan}|bx${isBoxJunction ? 1 : 0}|blk${blocked ? 1 : 0}|sh${fxCfg.showShadows ? 1 : 0}|sk${withSkirts ? 1 : 0}|lg${withLegs ? 1 : 0}|rv${withRivets ? 1 : 0}|z${cacheZ}${tread}`;
  const strSprite = getOrCreateBeltSprite(strKey, cacheZ, (sctx, ax, ay, cz) => {
    drawStraightBeltBaseRaw(
      sctx,
      ax,
      ay,
      cz,
      dispDir,
      isBridge,
      isSubCutaway,
      isBoxJunction,
      hasFwdConn,
      hasBackConn,
      leftSpan,
      rightSpan,
      blocked,
      fxCfg.showShadows,
      withSkirts,
      withLegs,
      withRivets
    );
    if (overview) {
      const u = (frame/8-1)*.52;
      const top = ay - (isBridge ? 13.5 : isSubCutaway ? -2 : 5.2)*cz;
      sctx.strokeStyle=accentCol;
      sctx.lineWidth=1.85*cz;
      sctx.beginPath();
      sctx.moveTo(ax+((u-.18)*fx0-.21*px0)*cz,top+((u-.18)*fy0-.21*py0)*cz);
      sctx.lineTo(ax+(u+.1)*fx0*cz,top+(u+.1)*fy0*cz);
      sctx.lineTo(ax+((u-.18)*fx0+.21*px0)*cz,top+((u-.18)*fy0+.21*py0)*cz);
      sctx.stroke();
    }
  });
  if (strSprite) {
    blitCachedSprite(ctx, strSprite, sx, sy, z);
  } else {
    drawStraightBeltBaseRaw(
      ctx,
      sx,
      sy,
      z,
      dispDir,
      isBridge,
      isSubCutaway,
      isBoxJunction,
      hasFwdConn,
      hasBackConn,
      leftSpan,
      rightSpan,
      blocked,
      fxCfg.showShadows,
      withSkirts,
      withLegs,
      withRivets
    );
  }

  if(overview && strSprite) {
    for(const item of b.beltItems) {
      const [x,y]=pt(item.progress*2-1,0,-2*z);
      drawBeltItemVisual(ctx,x,y,z,item.itemId);
    }
    return;
  }
  if(showDetails && z>1 && !isBoxJunction) {
    const turn=scrollPhase*Math.PI;
    for(const u of [-.65,.65]){
      const [x,y]=pt(u,py>0?.51:-.51,1.3*z);
      ctx.beginPath();
      ctx.arc(x,y,1.85*z,0,Math.PI*2);
      ctx.fillStyle=palette.alloy;
      ctx.fill();
      ctx.strokeStyle=palette.ink;
      ctx.lineWidth=.9*z;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(x+Math.cos(turn)*1.58*z,y+Math.sin(turn)*1.58*z);
      ctx.stroke();
    }
  }

  // 6. Batched Scrolling Rubber Ribbed Treads & Directional Chevron Cleats continuous across connected seams
  const uMinClip = hasBackConn ? -1.0 : isBoxJunction ? -0.70 : -0.76;
  const uMaxClip = hasFwdConn ? 1.0 : isBoxJunction ? 0.70 : 0.76;

  const pushSideBranchChevrons = (sideSign: -1 | 1, span: number, outward: boolean, evenOnly: boolean): boolean => {
    let drew = false;
    const minVMag = isBoxJunction ? 0.42 : 0.30;
    const maxVMag = span;
    const projSide = (s: number, lat: number): [number, number] =>
      pt(lat, sideSign * (outward ? s : -s));
    const sMin = outward ? minVMag : -maxVMag;
    const sMax = outward ? maxVMag : -minVMag;
    for (let k = -2; k <= 4; k += evenOnly ? 2 : cleatStep) {
      if (evenOnly && (k & 1) !== 0) continue;
      if (!evenOnly && (k & 1) === 0) continue;
      const sCenter = outward
        ? ((k + scrollPhase) / 4) * 2.0
        : -1.0 + ((k + scrollPhase) / 4) * 2.0;
      if (pushClippedChevron(projSide, sCenter, trackHalfW * 0.65, sMin, sMax, 0.08, 0.13)) {
        drew = true;
      }
    }
    return drew;
  };

  ctx.strokeStyle = blocked ? '#8E4343' : '#38414C';
  ctx.lineWidth = Math.max(1.2, 2.1 * z);
  ctx.beginPath();
  let hasMainBase = false;
  for (let k = -1; k <= 4; k += cleatStep) {
    const uCenter = -1.0 + ((k + scrollPhase) / 4) * 2.0;
    if (pushClippedChevron(pt, uCenter, trackHalfW * 0.84, uMinClip, uMaxClip, 0.08, 0.13)) {
      hasMainBase = true;
    }
  }
  if (leftSpan > 0 && pushSideBranchChevrons(-1, leftSpan, isSplitterOrFilter, false)) {
    hasMainBase = true;
  }
  if (rightSpan > 0 && pushSideBranchChevrons(1, rightSpan, isSplitterOrFilter, false)) {
    hasMainBase = true;
  }
  if (hasMainBase) ctx.stroke();

  // Batch accent chevrons (main belt + side chutes) into a single stroke call
  ctx.strokeStyle = accentCol;
  ctx.lineWidth = Math.max(1.1, 1.5 * z);
  ctx.beginPath();
  let hasAccent = false;
  for (let k = -2; k <= 4; k += 2) {
    const uCenter = -1.0 + ((k + scrollPhase) / 4) * 2.0;
    if (pushClippedChevron(pt, uCenter, trackHalfW * 0.36, uMinClip, uMaxClip, 0.07, 0.09)) {
      hasAccent = true;
    }
  }
  if (leftSpan > 0 && pushSideBranchChevrons(-1, leftSpan, isSplitterOrFilter, true)) {
    hasAccent = true;
  }
  if (rightSpan > 0 && pushSideBranchChevrons(1, rightSpan, isSplitterOrFilter, true)) {
    hasAccent = true;
  }
  if (hasAccent) ctx.stroke();

  // 8. Specialized Belt Unit Housings (Splitter/Filter 90°)
  if (isBoxJunction) {
    const leftConn = isSplitterOrFilter ? hasLeftOut : hasLeftFeed;
    const rightConn = isSplitterOrFilter ? hasRightOut : hasRightFeed;
    const filterItemId = b.defId === 'filter_belt' ? b.splitterConfig?.filterItem || '' : '';
    const filterItemColor = filterItemId ? ITEMS[filterItemId]?.color || '#86B88A' : null;
    const boxKey = `box|${isSplitterOrFilter ? 'sp' : 'mg'}|d${dispDir}|f${hasFwdConn ? 1 : 0}|b${hasBackConn ? 1 : 0}|l${leftConn ? 1 : 0}|r${rightConn ? 1 : 0}|blk${blocked ? 1 : 0}|fi${filterItemId}|sh${fxCfg.showShadows ? 1 : 0}|dt${showDetails ? 1 : 0}|q${fxCfg.quality}|cb${withCornerBolts ? 1 : 0}|z${cacheZ}`;
    const boxSprite = getOrCreateBeltSprite(boxKey, cacheZ, (sctx, ax, ay, cz) => {
      drawBoxJunctionHousingRaw(
        sctx,
        ax,
        ay,
        cz,
        dispDir,
        isSplitterOrFilter,
        hasFwdConn,
        hasBackConn,
        leftConn,
        rightConn,
        blocked,
        filterItemColor,
        withCornerBolts
      );
    });
    if (boxSprite) {
      blitCachedSprite(ctx, boxSprite, sx, sy, z);
    } else {
      drawBoxJunctionHousingRaw(
        ctx,
        sx,
        sy,
        z,
        dispDir,
        isSplitterOrFilter,
        hasFwdConn,
        hasBackConn,
        leftConn,
        rightConn,
        blocked,
        filterItemColor,
        withCornerBolts
      );
    }
  }

  // 9. Moving Items Riding Atop the Belt Deck (curving smoothly from side inputs when applicable)
  for (const item of b.beltItems) {
    if (isBoxJunction && item.progress > 0.16 && item.progress < 0.84) {
      continue; // Item passes hidden through the enclosed splitter tunnel
    }
    let ix: number;
    let iy: number;
    if (!isBoxJunction && (item.laneOffset === -1 || item.laneOffset === 1)) {
      const p = Math.max(0, Math.min(1, item.progress));
      const omt = 1 - p;
      const u = p * p;
      const v = omt * omt * item.laneOffset;
      [ix, iy] = pt(u, v, -2.0 * z);
    } else {
      const u = (item.progress - 0.5) * 2.0; // -1.0 -> +1.0 across full tile length
      [ix, iy] = pt(u, 0, -2.0 * z);
    }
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

  const isPaused = courier.waitTimer > 0 || getRenderEffectsConfig().reducedMotion;
  const stride = isPaused ? 0 : Math.sin(courier.walkCycle * 9.5);
  const bob = isPaused ? 0 : Math.abs(Math.cos(courier.walkCycle * 9.5)) * 1.3 * z;

  // 1. Ground shadow
  if (getRenderEffectsConfig().showShadows) {
    ctx.fillStyle = 'rgba(8, 12, 16, 0.32)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1 * z, 3.8 * z, 1.9 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }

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
      const itemCount = Math.min(2, Math.max(1, Math.floor(courier.qty || 1)));
      for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
        const offset = itemCount > 1 ? (itemIndex === 0 ? -1 : 1) * 2.1 * z : 0;
        const ix = sx + dirX * 3.6 * z - dirY * offset;
        const iy = sy - 8.0 * z - bob + dirY * 1.3 * z + dirX * offset;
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

const MAX_ROAD_SPRITES = 192;
const roadSpriteCache = new Map<string, CachedSpriteEntry>();

function drawRoadTileRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  connDR: boolean,
  connDL: boolean,
  connUL: boolean,
  connUR: boolean,
  variant: number
): void {
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const connCount = (connDR ? 1 : 0) + (connDL ? 1 : 0) + (connUL ? 1 : 0) + (connUR ? 1 : 0);

  // Tile-local (a, b) coordinates in [-1, 1]^2 where:
  // +a = DR edge (+1, 0), -a = UL edge (-1, 0), +b = DL edge (0, +1), -b = UR edge (0, -1)
  const tilePt = (a: number, b: number): [number, number] => [
    sx + (a - b) * (hw * 0.5),
    sy + (a + b) * (hh * 0.5),
  ];

  // Deterministic random generator for stable, organic trail details per tile variant
  const vx = variant * 17 + 3;
  const vy = variant * 29 + 7;
  const pathRnd = (seed: number): number => {
    let h = (vx * 374761393 + vy * 668265263 + seed * 1013904223) ^ 0x5bf03635;
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // If completely isolated tile, draw a charming rustic gravel clearing
  if (connCount === 0) {
    const rhw = hw * 1.01;
    const rhh = hh * 1.01;
    ctx.fillStyle = '#544231';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rhw * 0.46, rhh * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7E6953';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rhw * 0.36, rhh * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9B866E';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rhw * 0.22, rhh * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    const stoneColors = ['#A89883', '#C0B19D', '#6E5E4E', '#8A7A68'];
    for (let s = 0; s < 4; s++) {
      const ang = s * Math.PI * 0.5 + pathRnd(s) * 0.4;
      const radX = (4 + pathRnd(s + 5) * 5) * z * 0.5;
      const radY = radX * 0.5;
      const px = sx + Math.cos(ang) * radX;
      const py = sy + Math.sin(ang) * radY;
      const stoneR = (1.4 + pathRnd(s + 10) * 1.3) * z;

      ctx.fillStyle = 'rgba(35, 25, 18, 0.45)';
      ctx.beginPath();
      ctx.ellipse(px, py + 0.6 * z, stoneR, stoneR * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = stoneColors[s % stoneColors.length];
      ctx.beginPath();
      ctx.ellipse(px, py, stoneR, stoneR * 0.5, (pathRnd(s + 15) - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Half-widths in tile-local (a, b) units (edge midpoint is at 1.0)
  const wEarth = 0.70;
  const wTrail = 0.52;

  const edgeExt = 1.02; // 2% overlap strictly across connected tile edges to prevent subpixel seams

  const isStraightDR_UL = connCount === 2 && connDR && connUL;
  const isStraightDL_UR = connCount === 2 && connDL && connUR;
  const isTurn = connCount === 2 && !isStraightDR_UL && !isStraightDL_UR;

  const drawPolyAB = (pts: [number, number][], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    const [x0, y0] = tilePt(pts[0][0], pts[0][1]);
    ctx.moveTo(x0, y0);
    for (let i = 1; i < pts.length; i++) {
      const [xi, yi] = tilePt(pts[i][0], pts[i][1]);
      ctx.lineTo(xi, yi);
    }
    ctx.closePath();
    ctx.fill();
  };

  const drawHubCircleAB = (r: number, color: string) => {
    const segs = 12;
    const pts: [number, number][] = [];
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
    }
    drawPolyAB(pts, color);
  };

  const drawSmoothTurnLayer = (sa: -1 | 1, sb: -1 | 1, w: number, color: string) => {
    const rOut = 1 + w;
    const rIn = 1 - w;
    const steps = 8;
    const pts: [number, number][] = [];
    // Flat extension slightly past edge a = sa * edgeExt
    pts.push([sa * edgeExt, sb * (1 - rOut)]);
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push([sa * (1 - rOut * Math.cos(th)), sb * (1 - rOut * Math.sin(th))]);
    }
    // Flat extension slightly past edge b = sb * edgeExt
    pts.push([sa * (1 - rOut), sb * edgeExt]);
    pts.push([sa * (1 - rIn), sb * edgeExt]);
    for (let i = steps; i >= 0; i--) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push([sa * (1 - rIn * Math.cos(th)), sb * (1 - rIn * Math.sin(th))]);
    }
    pts.push([sa * edgeExt, sb * (1 - rIn)]);
    drawPolyAB(pts, color);
  };

  const drawCornerFilletAB = (sa: -1 | 1, sb: -1 | 1, w: number, color: string) => {
    const rIn = 1 - w;
    const steps = 6;
    const pts: [number, number][] = [[sa * w, sb * w]];
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push([sa * (1 - rIn * Math.cos(th)), sb * (1 - rIn * Math.sin(th))]);
    }
    drawPolyAB(pts, color);
  };

  const drawLayer = (w: number, color: string) => {
    if (isTurn) {
      const sa: -1 | 1 = connDR ? 1 : -1;
      const sb: -1 | 1 = connDL ? 1 : -1;
      drawSmoothTurnLayer(sa, sb, w, color);
      return;
    }

    if (isStraightDR_UL) {
      drawPolyAB(
        [
          [-edgeExt, -w],
          [edgeExt, -w],
          [edgeExt, w],
          [-edgeExt, w],
        ],
        color
      );
      return;
    }

    if (isStraightDL_UR) {
      drawPolyAB(
        [
          [-w, -edgeExt],
          [w, -edgeExt],
          [w, edgeExt],
          [-w, edgeExt],
        ],
        color
      );
      return;
    }

    // 1-way dead end or 3/4-way intersection: rounded center hub + bounded arms + inner corner fillets
    drawHubCircleAB(w, color);
    if (connDR) {
      drawPolyAB(
        [
          [0, -w],
          [edgeExt, -w],
          [edgeExt, w],
          [0, w],
        ],
        color
      );
    }
    if (connUL) {
      drawPolyAB(
        [
          [-edgeExt, -w],
          [0, -w],
          [0, w],
          [-edgeExt, w],
        ],
        color
      );
    }
    if (connDL) {
      drawPolyAB(
        [
          [-w, 0],
          [w, 0],
          [w, edgeExt],
          [-w, edgeExt],
        ],
        color
      );
    }
    if (connUR) {
      drawPolyAB(
        [
          [-w, -edgeExt],
          [w, -edgeExt],
          [w, 0],
          [-w, 0],
        ],
        color
      );
    }

    if (connCount >= 3) {
      if (connDR && connUR) drawCornerFilletAB(1, -1, w, color);
      if (connUR && connUL) drawCornerFilletAB(-1, -1, w, color);
      if (connUL && connDL) drawCornerFilletAB(-1, 1, w, color);
      if (connDL && connDR) drawCornerFilletAB(1, 1, w, color);
    }
  };

  // Concrete curb, painted shoulders and inset asphalt. Follow the road topology.
  drawLayer(wEarth + .1, '#414a50');
  drawLayer(wEarth + .04, '#abb3af');
  drawLayer(wEarth - .05, palette.asphalt);
  drawLayer(wTrail, '#505f6c');
  ctx.strokeStyle = '#f6df98';
  ctx.lineWidth = Math.max(.85,z);
  ctx.beginPath();
  if (isTurn) {
    const sa = connDR ? 1 : -1;
    const sb = connDL ? 1 : -1;
    for (let i=0; i<=6; i++) {
      const t = (.2 + .6*i/6)*Math.PI/2;
      const [x,y] = tilePt(sa*(1-Math.cos(t)), sb*(1-Math.sin(t)));
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
  } else {
    const dash = (a:number,b:number) => {
      ctx.moveTo(...tilePt(a*.18,b*.18));
      ctx.lineTo(...tilePt(a*.78,b*.78));
    };
    if(connDR) dash(1,0);
    if(connUL) dash(-1,0);
    if(connDL) dash(0,1);
    if(connUR) dash(0,-1);
  }
  ctx.stroke();
}

function isRailConnected(
  state: GameState,
  gx: number,
  gy: number,
  fromGx: number,
  fromGy: number
): boolean {
  if (gx < 0 || gx >= state.width || gy < 0 || gy >= state.height) return false;
  const tile = getTile(state, gx, gy);
  if (!tile || !tile.buildingId) return false;
  const b = state.buildings[tile.buildingId];
  if (!b) return false;
  if (b.defId === 'railway' || b.defId === 'bridge_rail') return true;
  if (b.defId === 'train_station') {
    const { corridor } = getStationTrackTiles(b);
    const first = corridor[0];
    const last = corridor[corridor.length - 1];
    const stepX = Math.sign(corridor[1].x - first.x);
    const stepY = Math.sign(corridor[1].y - first.y);
    if (gx === first.x && gy === first.y && fromGx === first.x - stepX && fromGy === first.y - stepY) {
      return true;
    }
    if (gx === last.x && gy === last.y && fromGx === last.x + stepX && fromGy === last.y + stepY) {
      return true;
    }
    return false;
  }
  if (b.defId === 'sales_tunnel') {
    const { entryTile, doorDir } = getSalesTunnelTrackTiles(b);
    const doorVecs: Record<Direction, [number, number]> = {
      0: [0, -1],
      1: [1, 0],
      2: [0, 1],
      3: [-1, 0],
    };
    const [dx, dy] = doorVecs[doorDir];
    return gx === entryTile.x && gy === entryTile.y && fromGx === entryTile.x + dx && fromGy === entryTile.y + dy;
  }
  return false;
}

function drawRailTileRaw(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  isBridge: boolean,
  connDR: boolean,
  connDL: boolean,
  connUL: boolean,
  connUR: boolean
): void {
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const connCount = (connDR ? 1 : 0) + (connDL ? 1 : 0) + (connUL ? 1 : 0) + (connUR ? 1 : 0);

  // Tile-local (a, b) in [-1, 1]^2 matching exact isometric grid & train_station scale (1 isoPt = 1.72 tilePt)
  const tilePt = (a: number, b: number, elevPx = 0): [number, number] => [
    sx + (a - b) * (hw * 0.5),
    sy + (a + b) * (hh * 0.5) - elevPx * z,
  ];

  // Unified track geometry matching train_station & sales_tunnel:
  const wBallast = 0.65;
  const wTie = 0.48;
  const wRail = 0.258;
  const edgeExt = 1.015;

  const isStraightDR_UL = connCount === 2 && connDR && connUL;
  const isStraightDL_UR = connCount === 2 && connDL && connUR;
  const isTurn = connCount === 2 && !isStraightDR_UL && !isStraightDL_UR;

  const drawPolyAB = (pts: [number, number][], color: string, elevPx = 0, stroke?: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    const [x0, y0] = tilePt(pts[0][0], pts[0][1], elevPx);
    ctx.moveTo(x0, y0);
    for (let i = 1; i < pts.length; i++) {
      const [xi, yi] = tilePt(pts[i][0], pts[i][1], elevPx);
      ctx.lineTo(xi, yi);
    }
    ctx.closePath();
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.stroke();
    }
  };

  const drawSmoothTurnBand = (
    sa: -1 | 1,
    sb: -1 | 1,
    rInOffset: number,
    rOutOffset: number,
    color: string,
    elevPx = 0
  ) => {
    const rOut = 1 + rOutOffset;
    const rIn = 1 - rInOffset;
    const steps = 10;
    const pts: [number, number][] = [];
    pts.push([sa * edgeExt, sb * (1 - rOut)]);
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push([sa * (1 - rOut * Math.cos(th)), sb * (1 - rOut * Math.sin(th))]);
    }
    pts.push([sa * (1 - rOut), sb * edgeExt]);
    pts.push([sa * (1 - rIn), sb * edgeExt]);
    for (let i = steps; i >= 0; i--) {
      const th = (i / steps) * (Math.PI / 2);
      pts.push([sa * (1 - rIn * Math.cos(th)), sb * (1 - rIn * Math.sin(th))]);
    }
    pts.push([sa * edgeExt, sb * (1 - rIn)]);
    drawPolyAB(pts, color, elevPx);
  };

  const drawArmBand = (w: number, color: string, elevPx = 0) => {
    if (isTurn) {
      const sa: -1 | 1 = connDR ? 1 : -1;
      const sb: -1 | 1 = connDL ? 1 : -1;
      drawSmoothTurnBand(sa, sb, w, w, color, elevPx);
      return;
    }

    if (isStraightDR_UL) {
      drawPolyAB(
        [
          [-edgeExt, -w],
          [edgeExt, -w],
          [edgeExt, w],
          [-edgeExt, w],
        ],
        color,
        elevPx
      );
      return;
    }

    if (isStraightDL_UR) {
      drawPolyAB(
        [
          [-w, -edgeExt],
          [w, -edgeExt],
          [w, edgeExt],
          [-w, edgeExt],
        ],
        color,
        elevPx
      );
      return;
    }

    // 1-way dead end or 3/4-way junction
    const hubLimit = connCount === 1 ? 0.65 : w;
    if (connCount === 1) {
      if (connDR) {
        drawPolyAB(
          [
            [-hubLimit, -w],
            [edgeExt, -w],
            [edgeExt, w],
            [-hubLimit, w],
          ],
          color,
          elevPx
        );
      } else if (connUL) {
        drawPolyAB(
          [
            [-edgeExt, -w],
            [hubLimit, -w],
            [hubLimit, w],
            [-edgeExt, w],
          ],
          color,
          elevPx
        );
      } else if (connDL) {
        drawPolyAB(
          [
            [-w, -hubLimit],
            [w, -hubLimit],
            [w, edgeExt],
            [-w, edgeExt],
          ],
          color,
          elevPx
        );
      } else if (connUR) {
        drawPolyAB(
          [
            [-w, -edgeExt],
            [w, -edgeExt],
            [w, hubLimit],
            [-w, hubLimit],
          ],
          color,
          elevPx
        );
      }
      return;
    }

    drawPolyAB(
      [
        [-w, -w],
        [w, -w],
        [w, w],
        [-w, w],
      ],
      color,
      elevPx
    );
    if (connDR) {
      drawPolyAB([[0, -w], [edgeExt, -w], [edgeExt, w], [0, w]], color, elevPx);
    }
    if (connUL) {
      drawPolyAB([[-edgeExt, -w], [0, -w], [0, w], [-edgeExt, w]], color, elevPx);
    }
    if (connDL) {
      drawPolyAB([[-w, 0], [w, 0], [w, edgeExt], [-w, edgeExt]], color, elevPx);
    }
    if (connUR) {
      drawPolyAB([[-w, -edgeExt], [w, -edgeExt], [w, 0], [-w, 0]], color, elevPx);
    }
    // Rounded junction corner fillets
    const drawFillet = (sa: -1 | 1, sb: -1 | 1) => {
      const rIn = 1 - w;
      const steps = 6;
      const pts: [number, number][] = [[sa * w, sb * w]];
      for (let i = 0; i <= steps; i++) {
        const th = (i / steps) * (Math.PI / 2);
        pts.push([sa * (1 - rIn * Math.cos(th)), sb * (1 - rIn * Math.sin(th))]);
      }
      drawPolyAB(pts, color, elevPx);
    };
    if (connDR && connUR) drawFillet(1, -1);
    if (connUR && connUL) drawFillet(-1, -1);
    if (connUL && connDL) drawFillet(-1, 1);
    if (connDL && connDR) drawFillet(1, 1);
  };

  // --- BRIDGE DECK & STEEL TRUSS GIRDERS (Railway Bridge only) ---
  if (isBridge) {
    const wDeck = 0.90;
    const wCurbIn = 0.74;
    const wCurbOut = 0.89;
    const girderDrop = 5.0 * z;

    // Helper for front-facing vertical deck girder wall between (a0, b0) and (a1, b1)
    const drawGirderWall = (a0: number, b0: number, a1: number, b1: number, col: string) => {
      const [x0, y0] = tilePt(a0, b0, 0.2);
      const [x1, y1] = tilePt(a1, b1, 0.2);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1, y1 + girderDrop);
      ctx.lineTo(x0, y0 + girderDrop);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#252A30';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.stroke();
    };

    // Subtle stone/steel bridge deck apron & vertical side girders
    if (isStraightDR_UL) {
      drawGirderWall(-edgeExt, wDeck, edgeExt, wDeck, '#4A525C');
    } else if (isStraightDL_UR) {
      drawGirderWall(wDeck, -edgeExt, wDeck, edgeExt, '#363D45');
    } else if (isTurn) {
      const sa: -1 | 1 = connDR ? 1 : -1;
      const sb: -1 | 1 = connDL ? 1 : -1;
      const rOut = 1 + wDeck;
      const steps = 8;
      // Draw subtle front-facing girder edge under outer/inner curve facing camera (+a / +b)
      if (sa === 1 || sb === 1) {
        const pts: [number, number][] = [];
        for (let i = 0; i <= steps; i++) {
          const th = (i / steps) * (Math.PI / 2);
          pts.push([sa * (1 - rOut * Math.cos(th)), sb * (1 - rOut * Math.sin(th))]);
        }
        ctx.fillStyle = '#3F464F';
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const [px, py] = tilePt(pts[i][0], pts[i][1], 0.2);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        for (let i = pts.length - 1; i >= 0; i--) {
          const [px, py] = tilePt(pts[i][0], pts[i][1], 0.2);
          ctx.lineTo(px, py + girderDrop);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else {
      if (!connDL) drawGirderWall(connUL ? -edgeExt : -wDeck, wDeck, connDR ? edgeExt : wDeck, wDeck, '#4A525C');
      if (!connDR) drawGirderWall(wDeck, connUR ? -edgeExt : -wDeck, wDeck, connDL ? edgeExt : wDeck, '#363D45');
    }

    // Reinforced bridge deck slab
    drawArmBand(wDeck, '#676F78', 0.2);

    // Side steel girder parapet curbs flanking ballast
    if (isTurn) {
      const sa: -1 | 1 = connDR ? 1 : -1;
      const sb: -1 | 1 = connDL ? 1 : -1;
      drawSmoothTurnBand(sa, sb, -wCurbIn, wCurbOut, '#8C959E', 1.2);
      drawSmoothTurnBand(sa, sb, wCurbOut, -wCurbIn, '#8C959E', 1.2);
    } else if (isStraightDR_UL) {
      drawPolyAB([[-edgeExt, -wCurbOut], [edgeExt, -wCurbOut], [edgeExt, -wCurbIn], [-edgeExt, -wCurbIn]], '#8C959E', 1.2);
      drawPolyAB([[-edgeExt, wCurbIn], [edgeExt, wCurbIn], [edgeExt, wCurbOut], [-edgeExt, wCurbOut]], '#7B848E', 1.2);
    } else if (isStraightDL_UR) {
      drawPolyAB([[-wCurbOut, -edgeExt], [-wCurbIn, -edgeExt], [-wCurbIn, edgeExt], [-wCurbOut, edgeExt]], '#8C959E', 1.2);
      drawPolyAB([[wCurbIn, -edgeExt], [wCurbOut, -edgeExt], [wCurbOut, edgeExt], [wCurbIn, edgeExt]], '#7B848E', 1.2);
    } else if (connCount === 1) {
      if (connDR || connUL) {
        const s0 = connUL ? -edgeExt : -0.65;
        const s1 = connDR ? edgeExt : 0.65;
        drawPolyAB([[s0, -wCurbOut], [s1, -wCurbOut], [s1, -wCurbIn], [s0, -wCurbIn]], '#8C959E', 1.2);
        drawPolyAB([[s0, wCurbIn], [s1, wCurbIn], [s1, wCurbOut], [s0, wCurbOut]], '#7B848E', 1.2);
      } else {
        const s0 = connUR ? -edgeExt : -0.65;
        const s1 = connDL ? edgeExt : 0.65;
        drawPolyAB([[-wCurbOut, s0], [-wCurbIn, s0], [-wCurbIn, s1], [-wCurbOut, s1]], '#8C959E', 1.2);
        drawPolyAB([[wCurbIn, s0], [wCurbOut, s0], [wCurbOut, s1], [wCurbIn, s1]], '#7B848E', 1.2);
      }
    }
  }

  // --- LAYER 1: GRAVEL BALLAST (exact #3C352E match to train_station) ---
  drawArmBand(wBallast, '#3C352E', 0.4);

  // --- LAYER 2: WOODEN RAILWAY SLEEPERS / TIES (exact #2B1F16 match to train_station) ---
  ctx.strokeStyle = '#2B1F16';
  ctx.lineWidth = Math.max(1.4, 2.0 * z);
  const drawTieLine = (a0: number, b0: number, a1: number, b1: number) => {
    const [x0, y0] = tilePt(a0, b0, 0.6);
    const [x1, y1] = tilePt(a1, b1, 0.6);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };

  if (isTurn) {
    const sa: -1 | 1 = connDR ? 1 : -1;
    const sb: -1 | 1 = connDL ? 1 : -1;
    for (let i = 0; i < 5; i++) {
      const th = ((i + 0.5) / 5) * (Math.PI / 2);
      const c = Math.cos(th);
      const s = Math.sin(th);
      const r0 = 1 - wTie;
      const r1 = 1 + wTie;
      drawTieLine(sa * (1 - r0 * c), sb * (1 - r0 * s), sa * (1 - r1 * c), sb * (1 - r1 * s));
    }
  } else if (isStraightDR_UL) {
    for (const pos of [-0.80, -0.40, 0, 0.40, 0.80]) {
      drawTieLine(pos, -wTie, pos, wTie);
    }
  } else if (isStraightDL_UR) {
    for (const pos of [-0.80, -0.40, 0, 0.40, 0.80]) {
      drawTieLine(-wTie, pos, wTie, pos);
    }
  } else if (connCount === 1) {
    const armOffsets = [0.80, 0.40, 0, -0.40];
    if (connDR) for (const o of armOffsets) drawTieLine(o, -wTie, o, wTie);
    if (connUL) for (const o of armOffsets) drawTieLine(-o, -wTie, -o, wTie);
    if (connDL) for (const o of armOffsets) drawTieLine(-wTie, o, wTie, o);
    if (connUR) for (const o of armOffsets) drawTieLine(-wTie, -o, wTie, -o);
  } else {
    // 3-way / 4-way junction ties
    if (connDR) for (const o of [0.80, 0.44]) drawTieLine(o, -wTie, o, wTie);
    if (connUL) for (const o of [-0.80, -0.44]) drawTieLine(o, -wTie, o, wTie);
    if (connDL) for (const o of [0.80, 0.44]) drawTieLine(-wTie, o, wTie, o);
    if (connUR) for (const o of [-0.80, -0.44]) drawTieLine(-wTie, o, wTie, o);
    drawTieLine(-wTie * 0.8, -wTie * 0.8, wTie * 0.8, wTie * 0.8);
    drawTieLine(-wTie * 0.8, wTie * 0.8, wTie * 0.8, -wTie * 0.8);
  }

  // --- LAYER 3: TWIN 2-PASS STEEL RAILS (exact #6E7882 web + #C8D0D8 crown match to train_station) ---
  const railPaths: [number, number][][] = [];

  const pushStraightAxisRails = (axis: 'a' | 'b', start: number, end: number) => {
    if (axis === 'a') {
      railPaths.push([[start, -wRail], [end, -wRail]]);
      railPaths.push([[start, wRail], [end, wRail]]);
    } else {
      railPaths.push([[-wRail, start], [-wRail, end]]);
      railPaths.push([[wRail, start], [wRail, end]]);
    }
  };

  const pushTurnRails = (sa: -1 | 1, sb: -1 | 1) => {
    const steps = 10;
    for (const r of [1 - wRail, 1 + wRail]) {
      const pts: [number, number][] = [];
      pts.push([sa * edgeExt, sb * (1 - r)]);
      for (let i = 0; i <= steps; i++) {
        const th = (i / steps) * (Math.PI / 2);
        pts.push([sa * (1 - r * Math.cos(th)), sb * (1 - r * Math.sin(th))]);
      }
      pts.push([sa * (1 - r), sb * edgeExt]);
      railPaths.push(pts);
    }
  };

  if (isTurn) {
    const sa: -1 | 1 = connDR ? 1 : -1;
    const sb: -1 | 1 = connDL ? 1 : -1;
    pushTurnRails(sa, sb);
  } else if (isStraightDR_UL) {
    pushStraightAxisRails('a', -edgeExt, edgeExt);
  } else if (isStraightDL_UR) {
    pushStraightAxisRails('b', -edgeExt, edgeExt);
  } else if (connCount === 1) {
    if (connDR) pushStraightAxisRails('a', -0.48, edgeExt);
    if (connUL) pushStraightAxisRails('a', -edgeExt, 0.48);
    if (connDL) pushStraightAxisRails('b', -0.48, edgeExt);
    if (connUR) pushStraightAxisRails('b', -edgeExt, 0.48);
  } else {
    // 3/4-way rail switch: draw connected straights + turning switch arcs
    if (connDR && connUL) pushStraightAxisRails('a', -edgeExt, edgeExt);
    else if (connDR) pushStraightAxisRails('a', -wRail, edgeExt);
    else if (connUL) pushStraightAxisRails('a', -edgeExt, wRail);

    if (connDL && connUR) pushStraightAxisRails('b', -edgeExt, edgeExt);
    else if (connDL) pushStraightAxisRails('b', -wRail, edgeExt);
    else if (connUR) pushStraightAxisRails('b', -edgeExt, wRail);

    if (connDR && connDL) pushTurnRails(1, 1);
    if (connDR && connUR) pushTurnRails(1, -1);
    if (connUL && connDL) pushTurnRails(-1, 1);
    if (connUL && connUR) pushTurnRails(-1, -1);
  }

  // Pass 3a: Steel rail web (#6E7882 shifted +0.4*z in Y)
  ctx.strokeStyle = '#6E7882';
  ctx.lineWidth = Math.max(2.0, 2.6 * z);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const path of railPaths) {
    for (let i = 0; i < path.length; i++) {
      const [px, py] = tilePt(path[i][0], path[i][1], 0.9);
      if (i === 0) ctx.moveTo(px, py + 0.4 * z);
      else ctx.lineTo(px, py + 0.4 * z);
    }
  }
  ctx.stroke();

  // Pass 3b: Bright steel rail running crown (#C8D0D8)
  ctx.strokeStyle = '#C8D0D8';
  ctx.lineWidth = Math.max(1.3, 1.8 * z);
  ctx.beginPath();
  for (const path of railPaths) {
    for (let i = 0; i < path.length; i++) {
      const [px, py] = tilePt(path[i][0], path[i][1], 0.9);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.stroke();

  // Heavy timber/amber buffer stop at dead-end track terminus (connCount === 1)
  if (connCount === 1) {
    ctx.strokeStyle = '#C49A57';
    ctx.lineWidth = Math.max(2.0, 2.8 * z);
    ctx.beginPath();
    if (connDR) {
      const [x0, y0] = tilePt(-0.48, -wRail * 1.35, 1.8);
      const [x1, y1] = tilePt(-0.48, wRail * 1.35, 1.8);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    } else if (connUL) {
      const [x0, y0] = tilePt(0.48, -wRail * 1.35, 1.8);
      const [x1, y1] = tilePt(0.48, wRail * 1.35, 1.8);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    } else if (connDL) {
      const [x0, y0] = tilePt(-wRail * 1.35, -0.48, 1.8);
      const [x1, y1] = tilePt(wRail * 1.35, -0.48, 1.8);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    } else if (connUR) {
      const [x0, y0] = tilePt(-wRail * 1.35, 0.48, 1.8);
      const [x1, y1] = tilePt(wRail * 1.35, 0.48, 1.8);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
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
    const variant = Math.abs((b.x * 73856093) ^ (b.y * 19349663)) & 7;

    if (typeof document !== 'undefined') {
      const mask = (connDR ? 1 : 0) | (connDL ? 2 : 0) | (connUL ? 4 : 0) | (connUR ? 8 : 0);
      const cacheZ = z > 1.55 ? 2.0 : z < 0.75 ? 1.0 : 1.5;
      const key = `m${mask}|v${variant}|z${cacheZ}`;
      let entry = roadSpriteCache.get(key);
      if (entry) {
        roadSpriteCache.delete(key);
        roadSpriteCache.set(key, entry);
      } else {
        const logicalW = 96;
        const logicalH = 52;
        const ax = 48 * cacheZ;
        const ay = 26 * cacheZ;
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(logicalW * cacheZ);
        canvas.height = Math.ceil(logicalH * cacheZ);
        const sctx = canvas.getContext('2d');
        if (sctx) {
          drawRoadTileRaw(sctx, ax, ay, cacheZ, connDR, connDL, connUL, connUR, variant);
          entry = { canvas, anchorX: ax, anchorY: ay, cacheZ };
          roadSpriteCache.set(key, entry);
          if (roadSpriteCache.size > MAX_ROAD_SPRITES) {
            const oldest = roadSpriteCache.keys().next().value;
            if (oldest) roadSpriteCache.delete(oldest);
          }
        }
      }
      if (entry) {
        const scale = z / entry.cacheZ;
        ctx.drawImage(
          entry.canvas,
          sx - entry.anchorX * scale,
          sy - entry.anchorY * scale,
          entry.canvas.width * scale,
          entry.canvas.height * scale
        );
        return;
      }
    }

    drawRoadTileRaw(ctx, sx, sy, z, connDR, connDL, connUL, connUR, variant);
    return;
  }

  // Railway Track & Railway Bridge matching Train Station track design
  const { rx, ry } = rotateGrid(b.x, b.y, state.width, state.height, camRot);
  const checkRailConn = (drx: number, dry: number): boolean => {
    const { gx, gy } = unrotateGrid(rx + drx, ry + dry, state.width, state.height, camRot);
    return isRailConnected(state, gx, gy, b.x, b.y);
  };

  let connDR = checkRailConn(1, 0);
  let connDL = checkRailConn(0, 1);
  let connUL = checkRailConn(-1, 0);
  let connUR = checkRailConn(0, -1);

  if (!connDR && !connDL && !connUL && !connUR) {
    const dispDir = ((b.rotation + camRot) % 4) as Direction;
    if (dispDir === 1 || dispDir === 3) {
      connDR = true;
      connUL = true;
    } else {
      connDL = true;
      connUR = true;
    }
  }

  drawRailTileRaw(ctx, sx, sy, z, b.defId === 'bridge_rail', connDR, connDL, connUL, connUR);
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

function computeWaterPumpScreenCoords(
  b: BuildingInstance,
  state: GameState,
  camera: CameraState,
  viewW: number,
  viewH: number
): WaterWheelRenderCoords {
  const pumpElev = getEffectiveTileElevation(state, b.x, b.y);
  const hPos = gridToScreen(b.x, b.y, pumpElev, camera, state, viewW, viewH);
  const orthoOffsets: ReadonlyArray<[number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  const diagOffsets: ReadonlyArray<[number, number]> = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];

  let targetX: number | null = null;
  let targetY: number | null = null;
  let targetTile: Tile | null = null;

  // Prefer open orthogonal water tile matching rotation first, then any orthogonal water tile
  for (const requireOpen of [true, false]) {
    if (targetTile) break;
    for (let r = 0; r < 4; r++) {
      const [dx, dy] = orthoOffsets[(b.rotation + r) % 4];
      const nt = getTile(state, b.x + dx, b.y + dy);
      if (nt && nt.biome === 'water' && (!requireOpen || !nt.platformId)) {
        targetX = b.x + dx;
        targetY = b.y + dy;
        targetTile = nt;
        break;
      }
    }
  }

  // Fallback to diagonal adjacent water tile if only diagonally touching water
  if (!targetTile) {
    for (const [dx, dy] of diagOffsets) {
      const nt = getTile(state, b.x + dx, b.y + dy);
      if (nt && nt.biome === 'water') {
        targetX = b.x + dx;
        targetY = b.y + dy;
        targetTile = nt;
        break;
      }
    }
  }

  if (targetTile !== null && targetX !== null && targetY !== null) {
    const wPos = gridToScreen(targetX, targetY, targetTile.elevation ?? 0, camera, state, viewW, viewH);
    const wTopPos = gridToScreen(targetX, targetY, pumpElev, camera, state, viewW, viewH);
    return {
      hx: hPos.sx,
      hy: hPos.sy,
      wx: wPos.sx,
      wy: wPos.sy,
      wyTop: wTopPos.sy,
      inWater: true,
    };
  }

  const [dx, dy] = orthoOffsets[b.rotation % 4];
  const wPos = gridToScreen(b.x + dx, b.y + dy, Math.max(0, pumpElev - 1), camera, state, viewW, viewH);
  const wTopPos = gridToScreen(b.x + dx, b.y + dy, pumpElev, camera, state, viewW, viewH);
  return {
    hx: hPos.sx,
    hy: hPos.sy,
    wx: wPos.sx,
    wy: wPos.sy,
    wyTop: wTopPos.sy,
    inWater: false,
  };
}

let platformMaskCanvas: HTMLCanvasElement | null = null;

function drawPilePlatformSubDeck(
  targetCtx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  wy: number,
  z: number,
  hw: number,
  hh: number,
  slabH: number,
  hideWestPile: boolean,
  hideSouthPile: boolean,
  hideEastPile: boolean,
  hideLeftSkirt: boolean,
  hideRightSkirt: boolean,
  hideLeftLandBrace: boolean,
  hideRightLandBrace: boolean
): void {
  // 1. Pilings & cross-bracing descending to water surface (wy)
  if (wy > sy + slabH * 0.4) {
    const westOff: [number, number] = [-hw * 0.72, 0];
    const southOff: [number, number] = [0, hh * 0.72];
    const eastOff: [number, number] = [hw * 0.72, 0];

    // Cross-bracing struts between front pilings (skip faces flush into land)
    targetCtx.strokeStyle = '#262F38';
    targetCtx.lineWidth = Math.max(1.0, 1.35 * z);
    const drawBrace = (a: [number, number], c: [number, number]) => {
      const topY1 = sy + a[1] + slabH * 0.85;
      const botY1 = wy + a[1] - 1 * z;
      const topY2 = sy + c[1] + slabH * 0.85;
      const botY2 = wy + c[1] - 1 * z;
      targetCtx.beginPath();
      targetCtx.moveTo(sx + a[0], topY1);
      targetCtx.lineTo(sx + c[0], botY2);
      targetCtx.moveTo(sx + a[0], botY1);
      targetCtx.lineTo(sx + c[0], topY2);
      targetCtx.stroke();
    };
    if (!hideLeftLandBrace) drawBrace(westOff, southOff);
    if (!hideRightLandBrace) drawBrace(southOff, eastOff);

    const visiblePiles: [number, number][] = [];
    if (!hideWestPile) visiblePiles.push(westOff);
    if (!hideSouthPile) visiblePiles.push(southOff);
    if (!hideEastPile) visiblePiles.push(eastOff);

    // Concrete / steel cylindrical pilings
    const pw = Math.max(1.4, 2.0 * z);
    for (const [ox, oy] of visiblePiles) {
      const px = sx + ox;
      const topY = sy + oy + slabH * 0.6;
      const botY = wy + oy;

      // Water surface ripple & wake
      targetCtx.fillStyle = 'rgba(13, 33, 50, 0.52)';
      targetCtx.beginPath();
      targetCtx.ellipse(px, botY, pw * 2.1, pw * 1.05, 0, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.strokeStyle = 'rgba(175, 214, 238, 0.30)';
      targetCtx.lineWidth = Math.max(0.7, 0.9 * z);
      targetCtx.beginPath();
      targetCtx.ellipse(px, botY, pw * 1.75, pw * 0.85, 0, 0.1, Math.PI - 0.1);
      targetCtx.stroke();

      // Pile shaft (lit left half + shaded right half)
      targetCtx.fillStyle = '#4B5663';
      targetCtx.fillRect(px - pw, topY, pw, Math.max(1, botY - topY));
      targetCtx.fillStyle = '#29313A';
      targetCtx.fillRect(px, topY, pw, Math.max(1, botY - topY));
      targetCtx.strokeStyle = '#151A20';
      targetCtx.lineWidth = Math.max(0.7, 0.9 * z);
      targetCtx.strokeRect(px - pw, topY, pw * 2, Math.max(1, botY - topY));

      // Steel pile cap collar directly under girder slab
      targetCtx.fillStyle = '#626F7D';
      targetCtx.fillRect(px - pw * 1.35, topY - 0.5 * z, pw * 2.7, 2.0 * z);
    }
  }

  // 2. Deck girder side skirts (front-left & front-right faces)
  if (!hideLeftSkirt) {
    targetCtx.fillStyle = '#3B4550';
    targetCtx.beginPath();
    targetCtx.moveTo(sx - hw, sy);
    targetCtx.lineTo(sx, sy + hh);
    targetCtx.lineTo(sx, sy + hh + slabH);
    targetCtx.lineTo(sx - hw, sy + slabH);
    targetCtx.closePath();
    targetCtx.fill();
    targetCtx.strokeStyle = '#191F26';
    targetCtx.lineWidth = Math.max(0.8, 1.0 * z);
    targetCtx.stroke();
  }

  if (!hideRightSkirt) {
    targetCtx.fillStyle = '#262D35';
    targetCtx.beginPath();
    targetCtx.moveTo(sx, sy + hh);
    targetCtx.lineTo(sx + hw, sy);
    targetCtx.lineTo(sx + hw, sy + slabH);
    targetCtx.lineTo(sx, sy + hh + slabH);
    targetCtx.closePath();
    targetCtx.fill();
    targetCtx.strokeStyle = '#191F26';
    targetCtx.lineWidth = Math.max(0.8, 1.0 * z);
    targetCtx.stroke();
  }
}

function drawPilePlatform(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  wy: number,
  z: number,
  b: BuildingInstance,
  isSelected: boolean,
  camera: CameraState,
  state: GameState,
  viewW: number,
  viewH: number
): void {
  const camRot = camera.rotation;
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const slabH = Math.max(2.6, 4.2 * z);
  const platElev = b.platformElevation ?? 3;
  const baseElev = getTile(state, b.x, b.y)?.elevation ?? 0;

  // Map screen-front edges (dispDir 1 = bottom-right, dispDir 2 = bottom-left) to world directions
  const dirBR = ((1 - camRot + 4) % 4) as Direction;
  const dirBL = ((2 - camRot + 4) % 4) as Direction;
  const nbBR = getTile(state, b.x + BELT_DIR_DX[dirBR], b.y + BELT_DIR_DY[dirBR]);
  const nbBL = getTile(state, b.x + BELT_DIR_DX[dirBL], b.y + BELT_DIR_DY[dirBL]);
  const nbSouth = getTile(
    state,
    b.x + BELT_DIR_DX[dirBR] + BELT_DIR_DX[dirBL],
    b.y + BELT_DIR_DY[dirBR] + BELT_DIR_DY[dirBL]
  );

  const blFlushLand = Boolean(nbBL && nbBL.biome !== 'water' && nbBL.elevation >= platElev);
  const brFlushLand = Boolean(nbBR && nbBR.biome !== 'water' && nbBR.elevation >= platElev);
  const southFlushLand = Boolean(nbSouth && nbSouth.biome !== 'water' && nbSouth.elevation >= platElev);

  const hideWestPile = blFlushLand;
  const hideEastPile = brFlushLand;
  const hideSouthPile = southFlushLand || (blFlushLand && brFlushLand);
  const hideLeftSkirt = blFlushLand || Boolean(nbBL?.platformId);
  const hideRightSkirt = brFlushLand || Boolean(nbBR?.platformId);

  // Collect foreground elevated terrain tiles that physically sit in front of this water tile
  const { rx: prx, ry: pry } = rotateGrid(b.x, b.y, state.width, state.height, camRot);
  const occluders: Tile[] = [];
  for (let drx = -1; drx <= 3; drx++) {
    for (let dry = -1; dry <= 3; dry++) {
      if (drx + dry < 1 || Math.abs(drx - dry) > 2) continue;
      const { gx, gy } = unrotateGrid(prx + drx, pry + dry, state.width, state.height, camRot);
      const nt = getTile(state, gx, gy);
      if (nt && nt.biome !== 'water' && nt.elevation > baseElev) {
        occluders.push(nt);
      }
    }
  }

  if (occluders.length > 0 && typeof document !== 'undefined') {
    if (!platformMaskCanvas) {
      platformMaskCanvas = document.createElement('canvas');
    }
    const dpr = Math.max(1, Math.min(2, ctx.getTransform().a || 1));
    const left = sx - hw * 1.15;
    const top = sy - hh - 4 * z;
    const boxW = Math.max(4, Math.ceil(hw * 2.3));
    const boxH = Math.max(4, Math.ceil((wy - sy) + hh * 2.4 + 14 * z));
    const reqW = Math.ceil(boxW * dpr);
    const reqH = Math.ceil(boxH * dpr);
    if (platformMaskCanvas.width < reqW) platformMaskCanvas.width = reqW;
    if (platformMaskCanvas.height < reqH) platformMaskCanvas.height = reqH;

    const pctx = platformMaskCanvas.getContext('2d');
    if (pctx) {
      pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pctx.globalCompositeOperation = 'source-over';
      pctx.clearRect(0, 0, boxW, boxH);
      pctx.save();
      pctx.translate(-left, -top);

      drawPilePlatformSubDeck(
        pctx,
        sx,
        sy,
        wy,
        z,
        hw,
        hh,
        slabH,
        hideWestPile,
        hideSouthPile,
        hideEastPile,
        hideLeftSkirt,
        hideRightSkirt,
        blFlushLand,
        brFlushLand
      );

      pctx.globalCompositeOperation = 'destination-out';
      pctx.fillStyle = '#000000';
      for (const nt of occluders) {
        const op = gridToScreen(nt.x, nt.y, nt.elevation, camera, state, viewW, viewH);
        const cliffH = (nt.elevation * ELEV_STEP + 6) * z;
        const skirt = Math.min(cliffH, 16 * z);
        pctx.beginPath();
        // Top diamond + front cliff silhouette of occluding land tile
        pctx.moveTo(op.sx, op.sy - hh);
        pctx.lineTo(op.sx + hw, op.sy);
        pctx.lineTo(op.sx + hw, op.sy + skirt);
        pctx.lineTo(op.sx, op.sy + hh + skirt);
        pctx.lineTo(op.sx - hw, op.sy + skirt);
        pctx.lineTo(op.sx - hw, op.sy);
        pctx.closePath();
        pctx.fill();
      }
      pctx.restore();
      pctx.globalCompositeOperation = 'source-over';

      ctx.drawImage(platformMaskCanvas, 0, 0, boxW * dpr, boxH * dpr, left, top, boxW, boxH);
    }
  } else {
    drawPilePlatformSubDeck(
      ctx,
      sx,
      sy,
      wy,
      z,
      hw,
      hh,
      slabH,
      hideWestPile,
      hideSouthPile,
      hideEastPile,
      hideLeftSkirt,
      hideRightSkirt,
      blFlushLand,
      brFlushLand
    );
  }

  // 3. Top concrete-steel industrial deck diamond
  const checker = (b.x + b.y) % 2 === 0;
  ctx.fillStyle = checker ? '#4F5964' : '#4A545F';
  ctx.beginPath();
  ctx.moveTo(sx, sy - hh);
  ctx.lineTo(sx + hw, sy);
  ctx.lineTo(sx, sy + hh);
  ctx.lineTo(sx - hw, sy);
  ctx.closePath();
  ctx.fill();

  // Subtle internal expansion joint & corner anchor plates
  ctx.strokeStyle = 'rgba(22, 27, 33, 0.35)';
  ctx.lineWidth = Math.max(0.7, 0.9 * z);
  ctx.stroke();

  if (z >= 0.7) {
    ctx.strokeStyle = 'rgba(28, 35, 43, 0.42)';
    ctx.beginPath();
    ctx.moveTo(sx, sy - hh * 0.72);
    ctx.lineTo(sx + hw * 0.72, sy);
    ctx.lineTo(sx, sy + hh * 0.72);
    ctx.lineTo(sx - hw * 0.72, sy);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#2A313A';
    for (const [bx, by] of [
      [0, -hh * 0.78],
      [hw * 0.78, 0],
      [0, hh * 0.78],
      [-hw * 0.78, 0],
    ]) {
      ctx.fillRect(sx + bx - 1.1 * z, sy + by - 0.8 * z, 2.2 * z, 1.6 * z);
    }
  }

  // 4. Perimeter steel curb & muted safety trim on open-water edges only
  const corners: [number, number][] = [
    [sx, sy - hh],
    [sx + hw, sy],
    [sx, sy + hh],
    [sx - hw, sy],
  ];
  for (let dir = 0 as Direction; dir < 4; dir = (dir + 1) as Direction) {
    const nx = b.x + BELT_DIR_DX[dir];
    const ny = b.y + BELT_DIR_DY[dir];
    const nb = getTile(state, nx, ny);
    if (!nb || nb.biome !== 'water' || nb.platformId) continue;
    const dispDir = ((dir + camRot) % 4) as Direction;
    const pA = corners[dispDir];
    const pB = corners[(dispDir + 1) % 4];
    ctx.strokeStyle = '#242B33';
    ctx.lineWidth = Math.max(1.8, 2.4 * z);
    ctx.beginPath();
    ctx.moveTo(pA[0], pA[1]);
    ctx.lineTo(pB[0], pB[1]);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(196, 154, 87, 0.65)';
    ctx.lineWidth = Math.max(0.9, 1.1 * z);
    ctx.beginPath();
    ctx.moveTo(pA[0], pA[1]);
    ctx.lineTo(pB[0], pB[1]);
    ctx.stroke();
  }

  if (isSelected) {
    ctx.strokeStyle = '#86B88A';
    ctx.lineWidth = Math.max(1.6, 2.2 * z);
    ctx.beginPath();
    ctx.moveTo(sx, sy - hh);
    ctx.lineTo(sx + hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx - hw, sy);
    ctx.closePath();
    ctx.stroke();
  }
}

function drawBeltJamHeadBadge(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  state: GameState,
  warningHitboxes?: WarningBadgeHitbox[],
  highlightedWarningId?: string | null
): void {
  if (b.id === '__ghost__' || b.status !== 'blocked') return;
  const fwdTarget = getBeltForwardTarget(state, b);
  const isJamHead = !fwdTarget || fwdTarget.status !== 'blocked';
  if (!isJamHead) return;

  const isBridge = b.defId === 'bridge_belt';
  const bx = sx;
  const by = sy - (isBridge ? 22 : 14) * z;
  const isHighlighted = highlightedWarningId === b.id;
  const radius = (isHighlighted ? 7.2 : 5.8) * z;

  if (isHighlighted) {
    ctx.fillStyle = 'rgba(229, 233, 236, 0.22)';
    ctx.beginPath();
    ctx.arc(bx, by, radius + 3 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#E05B5B';
  ctx.beginPath();
  ctx.arc(bx, by, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isHighlighted ? '#E5E9EC' : '#101419';
  ctx.lineWidth = isHighlighted ? 1.8 : 1.2;
  ctx.stroke();

  ctx.fillStyle = '#101419';
  ctx.font = `700 ${Math.max(8, Math.round(9 * z))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', bx, by + 0.5);

  if (warningHitboxes) {
    warningHitboxes.push({
      buildingId: b.id,
      x: bx,
      y: by,
      r: Math.max(11, radius + 4),
    });
  }
}

interface BuildingSpriteEntry {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  cacheZ: number;
  topLabelOffset: number;
}

const MAX_BUILDING_SPRITES = 200;
const buildingSpriteCache = new Map<string, BuildingSpriteEntry>();

let topoStatePool = new Uint8Array(512);
function acquireTopoState(size: number): Uint8Array {
  if (topoStatePool.length < size) {
    topoStatePool = new Uint8Array(Math.max(size, topoStatePool.length * 2));
  }
  topoStatePool.fill(0, 0, size);
  return topoStatePool;
}

const IDLE_CACHEABLE_EXCLUDED_DEFS = new Set<string>([
  'train_station',
  'water_wheel',
  'water_pump',
  'sales_tunnel',
  'worker_housing',
  'small_house',
  'medium_house',
  'large_house',
  'wind_turbine',
  'coal_power_plant',
  'livestock_farm',
]);

// Keep the expensive terrain pass out of the overview. Cache projected anchors
// in camera-independent coordinates, in back-to-front order for this rotation.
type OverviewAnchor = { b: BuildingInstance; x: number; y: number };
const overviewAnchors = new WeakMap<GameState, {
  revision: number;
  rotation: Direction;
  anchors: OverviewAnchor[];
}>();

function buildingAnchors(state: GameState, rotation: Direction) {
  const layout = getLayoutCache(state);
  const cached = overviewAnchors.get(state);
  if (cached?.revision === layout.rev && cached.rotation === rotation) return cached.anchors;

  const anchors: OverviewAnchor[] = [];
  for (const b of layout.all) {
    const def = BUILDINGS[b.defId];
    if (!def || def.isRoad || def.isBelt || def.isPlatform || def.isPowerLine || def.isWaterPipe ||
        (def.isRail && b.defId !== 'train_station' && b.defId !== 'sales_tunnel')) continue;
    const { w, h } = getRotatedFootprint(def, b.rotation);
    const { rx, ry } = rotateGrid(b.x + (w - 1) / 2, b.y + (h - 1) / 2, state.width, state.height, rotation);
    anchors.push({ b, x: (rx - ry) * TILE_W / 2, y: (rx + ry) * TILE_H / 2 });
  }
  anchors.sort((a, b) => a.y - b.y);
  overviewAnchors.set(state, { revision: layout.rev, rotation, anchors });
  return anchors;
}

export function drawOverviewBuildings(
  ctx: CanvasRenderingContext2D, state: GameState, camera: CameraState,
  width: number, height: number, quality: GraphicsQuality, settings: {showShadows?: boolean; showBuildingDetails?: boolean} = {}
) {
  const { zoom, rotation } = camera;
  const { rx, ry } = rotateGrid(camera.x, camera.y, state.width, state.height, rotation);
  const left = width / 2 - (rx - ry) * TILE_W / 2 * zoom;
  const top = height / 2 - (rx + ry) * TILE_H / 2 * zoom;
  const margin = 200 * zoom;
  const previous = getRenderEffectsConfig();
  setRenderEffectsConfig({
    ...previous, quality, reducedMotion: true, showShadows: settings.showShadows ?? detail[quality].shadow > 0,
    showBuildingDetails: settings.showBuildingDetails ?? (quality !== 'ultra_low' && quality !== 'performance'),
    showAnimatedMachinery: false, showAmbientAnimations: false, showParticlesAndSmoke: false,
    showCouriers: false,
  });
  try {
    for (const { b, x, y } of buildingAnchors(state, rotation)) {
      const sx = left + x * zoom;
      const sy = top + y * zoom;
      if (sy > height + margin) break;
      if (sy < -margin || sx < -margin || sx > width + margin) continue;
      drawBuildingVisual(ctx, sx, sy, zoom, b, false, 0, rotation, false, state,
        undefined, undefined, undefined, true);
    }
  } finally {
    setRenderEffectsConfig(previous);
  }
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
  waterWheelPos?: WaterWheelRenderCoords,
  overview = false
): void {
  const def = BUILDINGS[b.defId];
  if (!def) return;

  if (def.isBelt) {
    drawConveyorTile(ctx, sx, sy, z, b, camRot, timeSec, showBottlenecks, state);
    if (showBottlenecks) {
      drawBeltJamHeadBadge(ctx, sx, sy, z, b, state, warningHitboxes, highlightedWarningId);
    }

    return;
  }

  if (def.isRoad || def.isRail) {
    if (b.defId !== 'train_station' && b.defId !== 'sales_tunnel') {
      drawRoadOrRail(ctx, sx, sy, z, b, camRot, state);
      return;
    }
  }

  let stationSignalStatus: 'green' | 'yellow' | 'red' | 'idle' | undefined;
  if (!overview && b.defId === 'train_station') {
    let totalStored = 0;
    const inv = b.storageInventory;
    if (inv) {
      for (const k in inv) totalStored += inv[k as keyof typeof inv] || 0;
    }
    const cap = b.storageLimit || def.storageCapacity || 240;
    const boundTrain = getStationTrain(state, b.id);
    if (cap > 0 && totalStored >= cap) {
      stationSignalStatus = 'red';
    } else if (boundTrain) {
      stationSignalStatus =
        boundTrain.cyclePhase === 'at_station' || boundTrain.state === 'loading' ? 'green' : 'yellow';
    } else {
      stationSignalStatus = 'idle';
    }
  }

  let topLabelY = sy - 20 * z;
  const fx = getRenderEffectsConfig();
  const isRunning = b.status === 'running';
  const distant = z < .78 && !isSelected;
  const motion = overview || b.id==='__ghost__' ? null : sampleMotion(b,state.simTimeSec,fx.wallTime ?? timeSec);
  const age = !motion || fx.reducedMotion ? 1 : Math.max(0,Math.min(1,((fx.wallTime ?? timeSec)-motion.upgrade)/.68));
  const phase = motion?.phase ?? b.craftProgress;
  const layered = !distant && (newWorkshops.has(b.defId) || b.defId === 'distribution_center');
  const machineClock=fx.reducedMotion ? 0 : b.recipeId && motion ? motion.machineTime : timeSec;
  const isCacheEligible =
    !isSelected &&
    b.id !== '__ghost__' &&
    b.constructionProgress >= 1 &&
    b.defId !== 'train_station' &&
    b.defId !== 'water_wheel' &&
    b.defId !== 'water_pump' &&
    b.defId !== 'sales_tunnel' &&
    age >= 1 &&
    (distant || layered ||
      (!fx.showAnimatedMachinery &&
        !fx.showParticlesAndSmoke &&
        (!fx.showAmbientAnimations || b.defId !== 'livestock_farm')) ||
      (!isRunning && !IDLE_CACHEABLE_EXCLUDED_DEFS.has(b.defId)));

  let cachedDrawn = false;
  if (isCacheEligible && typeof document !== 'undefined') {
    const cacheZ = z > 1.55 ? 2.0 : z < 0.75 ? 1.0 : 1.5;
    const recipeKey = b.defId === 'crystal_processor' ? `|rec:${b.recipeId || ''}` : '';
    const key = `${b.defId}|lv${b.level}|${b.status}|layers${+layered}|${+!!(fx.showCouriers && b.assignedWorkers)}|br${b.rotation}|cr${camRot}|r${isRunning ? 1 : 0}|q${fx.quality}|sh${fx.showShadows ? 1 : 0}|dt${fx.showBuildingDetails ? 1 : 0}|z${cacheZ}${recipeKey}`;
    let entry = buildingSpriteCache.get(key);
    if (entry) {
      buildingSpriteCache.delete(key);
      buildingSpriteCache.set(key, entry);
    } else {
      const { w, h } = getRotatedFootprint(def, b.rotation);
      const dispW = camRot === 1 || camRot === 3 ? h : w;
      const dispH = camRot === 1 || camRot === 3 ? w : h;
      const halfSpanX = (dispW + dispH) * (TILE_W * 0.25) + 44;
      const padBot = (dispW + dispH) * (TILE_H * 0.25) + 28;
      const padTop =
        b.defId === 'advanced_residential_complex'
          ? 168
          : b.defId === 'coal_power_plant'
          ? 136
          : (dispW + dispH) * (TILE_H * 0.25) + 86;
      const spriteCanvas = document.createElement('canvas');
      spriteCanvas.width = Math.max(1, Math.ceil(halfSpanX * 2 * cacheZ));
      spriteCanvas.height = Math.max(1, Math.ceil((padTop + padBot) * cacheZ));
      const sctx = spriteCanvas.getContext('2d');
      if (sctx) {
        const ax = halfSpanX * cacheZ;
        const ay = padTop * cacheZ;
        // The overview uses the rest pose. Keep per-frame work for visible cargo.
        const rawTopY = drawDetailedBuilding(
          sctx,
          ax,
          ay,
          cacheZ,
          b,
          false,
          0,
          camRot,
          undefined,
          undefined,
          0,
          1,
          layered
        );
        entry = {
          canvas: spriteCanvas,
          anchorX: ax,
          anchorY: ay,
          cacheZ,
          topLabelOffset: (rawTopY - ay) / cacheZ,
        };
        buildingSpriteCache.set(key, entry);
        if (buildingSpriteCache.size > MAX_BUILDING_SPRITES) {
          const oldest = buildingSpriteCache.keys().next().value;
          if (oldest) buildingSpriteCache.delete(oldest);
        }
      }
    }
    if (entry) {
      const scale = z / entry.cacheZ;
      ctx.drawImage(
        entry.canvas,
        sx - entry.anchorX * scale,
        sy - entry.anchorY * scale,
        entry.canvas.width * scale,
        entry.canvas.height * scale
      );
      if(layered)drawEquipment(ctx,sx,sy,z,b,def,camRot,phase,machineClock);
      topLabelY = sy + entry.topLabelOffset * z;
      cachedDrawn = true;
    }
  }

  if (!cachedDrawn) {
    topLabelY = drawDetailedBuilding(
      ctx,
      sx,
      sy,
      z,
      b,
      isSelected,
      machineClock,
      camRot,
      waterWheelPos,
      stationSignalStatus,
      phase,
      1-(1-age)**3
    );
  }

  if (overview) return;
  if (age<1) sparks(ctx,sx,sy,z,age,true);
  if (motion && z>=.85 && state.simTimeSec-motion.produced < .45) {
    sparks(ctx,sx,sy-17*z,z,(state.simTimeSec-motion.produced)/.45,false);
  }

  // Operational warning badge (steady industrial indicator)
  if (hasCanvasWarningBadge(b.status)) {
    const bx = b.defId === 'water_wheel' && waterWheelPos ? waterWheelPos.hx : sx;
    const by = topLabelY;
    const isHighlighted = highlightedWarningId === b.id;
    const radius = Math.max(6, (isHighlighted ? 9 : 7.5) * z);

    if (isHighlighted) {
      ctx.fillStyle = 'rgba(229, 233, 236, 0.22)';
      ctx.beginPath();
      ctx.arc(bx, by, radius + 3 * z, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle =
      b.status === 'no_power' || b.status === 'no_water' || b.status === 'no_deposit'
        ? palette.red
        : b.status === 'output_full'
        ? palette.orange
        : palette.amber;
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
        ? 'ϟ'
        : b.status === 'no_water'
        ? ''
        : b.status === 'no_deposit'
        ? '✕'
        : b.status === 'output_full'
        ? '■'
        : b.status === 'no_workers' ? '♟' : '!';
    if (b.status==='no_water') {
      ctx.beginPath();
      ctx.moveTo(bx,by-radius*.72);
      ctx.quadraticCurveTo(bx-radius*.95,by+radius*.52,bx,by+radius*.57);
      ctx.quadraticCurveTo(bx+radius*.95,by+radius*.52,bx,by-radius*.72);
      ctx.fill();
    } else ctx.fillText(sym, bx, by + 0.5);

    if (showBottlenecks && b.status === 'missing_input' && b.missingItem && ITEMS[b.missingItem] && z >= 0.65) {
      ctx.fillStyle = ITEMS[b.missingItem].color;
      ctx.beginPath();
      ctx.arc(bx + radius * 0.72, by + radius * 0.68, 2.7 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#101419';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.stroke();
    }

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

export interface TrainHitbox {
  trainId: string;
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
  relocatingBuildingId?: string | null;
  buildRotation: Direction;
  selectedBuildingId: string | null;
  selectedTrainId?: string | null;
  overlayMode: OverlayMode;
  showGridLines: boolean;
  showBottlenecks: boolean;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
  fewerParticles?: boolean;
  noFlashes?: boolean;
  showShadows?: boolean;
  showBuildingDetails?: boolean;
  showParticlesAndSmoke?: boolean;
  showAmbientAnimations?: boolean;
  showAnimatedMachinery?: boolean;
  showCouriers?: boolean;
  showFloatingTexts?: boolean;
  warningHitboxes?: WarningBadgeHitbox[];
  trainHitboxes?: TrainHitbox[];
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
  const quality = input.graphicsQuality || 'balanced';
  const isVeryLow = quality === 'ultra_low';
  const isLowPerf = quality === 'performance' || isVeryLow;
  const showShadows = input.showShadows ?? !isVeryLow;
  const wallTime = timeSec;
  timeSec = input.reducedMotion ? 0 : state.simTimeSec;
  const showBuildingDetails = input.showBuildingDetails ?? !isLowPerf;
  const showParticlesAndSmoke = (input.showParticlesAndSmoke ?? !isLowPerf) && !input.reducedMotion && camera.zoom>=.78;
  const showAmbientAnimations = (input.showAmbientAnimations ?? !isLowPerf) && !input.reducedMotion;
  const showAnimatedMachinery = (input.showAnimatedMachinery ?? !isVeryLow) && !input.reducedMotion;
  setRenderEffectsConfig({
    quality, wallTime,
    noFlashes: input.noFlashes,
    fewerParticles: input.fewerParticles,
    reducedMotion: input.reducedMotion,
    showCouriers: input.showCouriers ?? true,
    showShadows,
    showBuildingDetails,
    showParticlesAndSmoke,
    showAmbientAnimations,
    showAnimatedMachinery,
  });
  const layoutCache = getLayoutCache(state);

  ctx.fillStyle = DEEP_SEA;
  ctx.fillRect(0, 0, viewW, viewH);
  if (input.warningHitboxes) {
    input.warningHitboxes.length = 0;
  }
  if (input.trainHitboxes) {
    input.trainHitboxes.length = 0;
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

  const sea: SeaEntry[] = [];
  const drawSeaDetail = z >= 0.28 && !isVeryLow;
  const rotMaxRx = rot === 1 || rot === 3 ? height - 1 : width - 1;
  const rotMaxRy = rot === 1 || rot === 3 ? width - 1 : height - 1;
  const minU = ((-halfViewW - margin) / z + camIsoX) / halfTileW;
  const maxU = ((halfViewW + margin) / z + camIsoX) / halfTileW;
  const minV = Math.max(
    drawSeaDetail ? -Infinity : 0,
    Math.floor(((-halfViewH - margin) / z + camIsoY) / halfTileH)
  );
  const maxV = Math.min(
    drawSeaDetail ? Infinity : rotMaxRx + rotMaxRy,
    Math.ceil(((halfViewH + margin) / z + camIsoY + 9 * ELEV_STEP) / halfTileH)
  );

  for (let v = minV; v <= maxV; v++) {
    const rxStart = Math.max(drawSeaDetail ? -Infinity : Math.max(0, v - rotMaxRy), Math.ceil((v + minU) * 0.5));
    const rxEnd = Math.min(drawSeaDetail ? Infinity : Math.min(rotMaxRx, v), Math.floor((v + maxU) * 0.5));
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
      const sx = halfViewW + ((rx - ry) * halfTileW - camIsoX) * z;
      if (gx < 0 || gy < 0 || gx >= width || gy >= height) {
        const sy = halfViewH + (baseIsoY - camIsoY) * z;
        if (sy >= -halfTileH * z && sy <= viewH + halfTileH * z &&
            sx >= -halfTileW * z && sx <= viewW + halfTileW * z) {
          sea.push({ tile: { x: gx, y: gy }, sx, sy });
        }
        continue;
      }
      const tile = state.tiles[gy * width + gx];
      if (!tile) continue;
      const sy = halfViewH + (baseIsoY - tile.elevation * ELEV_STEP - camIsoY) * z;
      if (sy < -margin || sy > viewH + margin || sx < -margin || sx > viewW + margin) {
        continue;
      }
      visibleEntries.push({ tile, rx, ry, sx, sy });
    }
  }

  // Pass 1: Cached Offscreen Terrain Chunks + Subtle Water Shimmer
  const cacheZoom = isLowPerf || z < .78 ? 1 : TERRAIN_CACHE_ZOOM;

  const configKey = `${state.seed}|${state.width}x${state.height}|q${getRenderEffectsConfig().quality}|g${input.showGridLines ? 1 : 0}|t${state.terrainRevision ?? 0}|z${cacheZoom}`;
  if (terrainWorld !== state || configKey !== terrainCacheConfigKey) {
    terrainWorld = state;
    terrainChunkCache.clear();
    terrainCacheConfigKey = configKey;
  }

  const chunksX = Math.ceil(width / TERRAIN_CHUNK_TILES);
  const chunksY = Math.ceil(height / TERRAIN_CHUNK_TILES);
  const visibleChunks: TerrainChunkEntry[] = [];

  const dpr=ctx.getTransform().a;
  const pxW=Math.ceil(viewW*dpr),pxH=Math.ceil(viewH*dpr);
  const key=[terrainCacheConfigKey,rot,camIsoX,camIsoY,z,viewW,viewH,dpr].join('|');
  const stable=backdrop?.world===state && backdrop.key===key;
  if (!stable) {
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

  }

  if (stable || visibleChunks.length > 0) {
    if(!stable){
      const canvas=backdrop?.canvas ?? document.createElement('canvas');
      if(canvas.width!==pxW)canvas.width=pxW;
      if(canvas.height!==pxH)canvas.height=pxH;
      const target=canvas.getContext('2d',{alpha:false})!;
      target.setTransform(dpr,0,0,dpr,0,0);
      target.fillStyle = sea.length ? 'rgb(33, 125, 160)' : DEEP_SEA;
      target.fillRect(0, 0, viewW, viewH);
      for (const entry of sea) {
        drawWaterTileBaseDetail(target, entry.sx, entry.sy, z, entry.tile, state, rot);
      }
      visibleChunks.sort((a, b) => a.crx + a.cry - (b.crx + b.cry));
      for (const chunk of visibleChunks) {
        const destX = halfViewW + (chunk.originWx - camIsoX) * z;
        const destY = halfViewH + (chunk.originWy - camIsoY) * z;
        const destW = (chunk.canvas.width / cacheZoom) * z;
        const destH = (chunk.canvas.height / cacheZoom) * z;
        target.drawImage(chunk.canvas, destX, destY, destW, destH);
      }
      backdrop={canvas,key,world:state};
    }
    ctx.drawImage(backdrop!.canvas,0,0,pxW/dpr,pxH/dpr);
  } else {
    for (const entry of visibleEntries) {
      drawTileDiamond(ctx, entry.sx, entry.sy, z, entry.tile, timeSec, input.showGridLines, true);
      if (entry.tile.biome === 'water') {
        drawWaterTileBaseDetail(ctx, entry.sx, entry.sy, z, entry.tile, state, rot);
      }
    }
  }

  // Connected animated water swells, cross-ripples & coastal surf
  drawConnectedWaterWaves(
    ctx,
    visibleEntries,
    sea,
    state,
    rot,
    z,
    viewW,
    viewH,
    timeSec,
    showAmbientAnimations,
    isLowPerf
  );

  // Keep the build grid local and independent of the baked terrain cache.
  if (!input.showGridLines && input.activeBuildDefId && input.hoveredTile) {
    ctx.beginPath();
    for (const {tile,sx,sy} of visibleEntries) {
      if(Math.abs(tile.x-input.hoveredTile.gx)>6 || Math.abs(tile.y-input.hoveredTile.gy)>6)continue;
      ctx.moveTo(sx-32*z,sy);
      ctx.lineTo(sx,sy+16*z);
      ctx.lineTo(sx+32*z,sy);
    }
    ctx.lineWidth=1;
    ctx.strokeStyle='#14213d64';
    ctx.stroke();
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
      if (entry.tile.biome !== 'water' && pId && state.expansion.plots[pId] && !state.expansion.plots[pId].purchased) {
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

  if (input.overlayMode === 'water' || !showSubterraneanXray) {
    for (const entry of visibleEntries) {
      const { tile, sx, sy } = entry;
      if (input.overlayMode === 'water' && tile.waterPipeId) {
        const pPos = gridToScreen(tile.x, tile.y, getEffectiveTileElevation(state, tile.x, tile.y), camera, state, viewW, viewH);
        ctx.strokeStyle = '#4B7D9E';
        ctx.lineWidth = Math.max(2.2, 4 * z);
        ctx.beginPath();
        ctx.arc(pPos.sx, pPos.sy - 2 * z, 4 * z, 0, Math.PI * 2);
        ctx.fillStyle = '#6999BF';
        ctx.fill();
        ctx.stroke();
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ]) {
          const nb = getTile(state, tile.x + dx, tile.y + dy);
          if (nb && nb.waterPipeId) {
            const npos = gridToScreen(nb.x, nb.y, getEffectiveTileElevation(state, nb.x, nb.y), camera, state, viewW, viewH);
            ctx.beginPath();
            ctx.moveTo(pPos.sx, pPos.sy - 2 * z);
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

          // Subtle subterranean flow path cue (handles curved turns too)
          if (z >= 0.65) {
            const ugTopo = getBeltTopology(state, ug);
            const outDisp = ((ug.rotation + camera.rotation) % 4) as Direction;
            const inDisp = ((ugTopo.inputFromDir + camera.rotation) % 4) as Direction;
            const [ox, oy] = EDGE_MID_VEC[outDisp];
            const [ix, iy] = EDGE_MID_VEC[inDisp];
            ctx.strokeStyle = '#7DA4C4';
            ctx.lineWidth = Math.max(1.0, 1.4 * z);
            ctx.beginPath();
            ctx.moveTo(sx + ix * z * 0.22, sy + iy * z * 0.22);
            ctx.lineTo(sx, sy);
            ctx.lineTo(sx + ox * z * 0.28, sy + oy * z * 0.28);
            ctx.stroke();
          }
        }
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
        kind: 'platform';
        rx0: number;
        rx1: number;
        ry0: number;
        ry1: number;
        centerDepth: number;
        layerPriority: number;
        b: BuildingInstance;
        sx: number;
        sy: number;
        wy: number;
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
  const addedPlatforms = new Set<string>();

  for (const entry of visibleEntries) {
    const { tile, rx, ry, sx, sy } = entry;

    if (tile.platformId && !addedPlatforms.has(tile.platformId)) {
      const plat = state.buildings[tile.platformId];
      if (plat) {
        addedPlatforms.add(plat.id);
        const platElev = getEffectiveTileElevation(state, plat.x, plat.y);
        const platPos = gridToScreen(plat.x, plat.y, platElev, camera, state, viewW, viewH);
        const c0 = rotateGrid(plat.x, plat.y, width, height, camera.rotation);
        sceneItems.push({
          kind: 'platform',
          rx0: c0.rx - 0.5,
          rx1: c0.rx + 0.5,
          ry0: c0.ry - 0.5,
          ry1: c0.ry + 0.5,
          centerDepth: c0.rx + c0.ry,
          layerPriority: 0,
          b: plat,
          sx: platPos.sx,
          sy: platPos.sy,
          wy: sy,
        });
      }
    }

    if (!tile.buildingId && tile.deposit && tile.deposit !== 'oil') {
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
        const centerElev = getEffectiveTileElevation(state, b.x, b.y);
        const pos = gridToScreen(anchorCenterX, anchorCenterY, centerElev, camera, state, viewW, viewH);
        const wwPos =
          b.defId === 'water_wheel'
            ? computeWaterWheelScreenCoords(b, state, camera, viewW, viewH)
            : b.defId === 'water_pump'
            ? computeWaterPumpScreenCoords(b, state, camera, viewW, viewH)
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
        const bbElev = getEffectiveTileElevation(state, bb.x, bb.y);
        const bbPos = gridToScreen(bb.x, bb.y, bbElev, camera, state, viewW, viewH);
        sceneItems.push({
          kind: 'bridge',
          rx0: rx - 0.5,
          rx1: rx + 0.5,
          ry0: ry - 0.5,
          ry1: ry + 0.5,
          centerDepth: rx + ry,
          layerPriority: 2,
          b: bb,
          sx: bbPos.sx,
          sy: bbPos.sy,
        });
      }
    }
  }

  if (input.showCouriers !== false) {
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
  }

  sceneItems.sort((a, b) => a.centerDepth - b.centerDepth || a.layerPriority - b.layerPriority);

  const itemCount = sceneItems.length;
  const DEPTH_EPS = 1e-4;
  const topoState = acquireTopoState(itemCount);
  const drawOrder: number[] = [];
  const multiTileIndices: number[] = [];
  for (let i = 0; i < itemCount; i++) {
    const it = sceneItems[i];
    if (it.rx1 - it.rx0 > 1.05 || it.ry1 - it.ry0 > 1.05) {
      multiTileIndices.push(i);
    }
  }

  const isStrictlyBehind = (a: SceneItem, b: SceneItem): boolean => {
    const xOverlap = Math.min(a.rx1, b.rx1) - Math.max(a.rx0, b.rx0) > DEPTH_EPS;
    const yOverlap = Math.min(a.ry1, b.ry1) - Math.max(a.ry0, b.ry0) > DEPTH_EPS;
    if (a.rx1 <= b.rx0 + DEPTH_EPS && yOverlap) return true;
    if (a.ry1 <= b.ry0 + DEPTH_EPS && xOverlap) return true;
    if (xOverlap && yOverlap && a.layerPriority < b.layerPriority) return true;
    return false;
  };

  let scanMinIdx = 0;
  let multiStartPtr = 0;
  const visitItem = (idx: number) => {
    if (topoState[idx] !== 0) return;
    topoState[idx] = 1;
    const target = sceneItems[idx];
    const isTargetMulti = target.rx1 - target.rx0 > 1.05 || target.ry1 - target.ry0 > 1.05;
    const localMaxDepth = target.centerDepth + (isTargetMulti ? 8.0 : 1.05);
    for (let j = scanMinIdx; j < itemCount; j++) {
      const cand = sceneItems[j];
      if (cand.centerDepth > localMaxDepth) break;
      if (j === idx || topoState[j] !== 0) continue;
      if (cand.rx0 > target.rx1 + DEPTH_EPS || cand.ry0 > target.ry1 + DEPTH_EPS) continue;
      if (isStrictlyBehind(cand, target)) {
        visitItem(j);
      }
    }
    if (!isTargetMulti && multiTileIndices.length > 0) {
      const multiMaxDepth = target.centerDepth + 8.0;
      for (let m = multiStartPtr; m < multiTileIndices.length; m++) {
        const j = multiTileIndices[m];
        if (j < scanMinIdx || j === idx || topoState[j] !== 0) continue;
        const cand = sceneItems[j];
        if (cand.centerDepth <= localMaxDepth) continue;
        if (cand.centerDepth > multiMaxDepth) break;
        if (cand.rx0 > target.rx1 + DEPTH_EPS || cand.ry0 > target.ry1 + DEPTH_EPS) continue;
        if (isStrictlyBehind(cand, target)) {
          visitItem(j);
        }
      }
    }
    topoState[idx] = 2;
    drawOrder.push(idx);
  };

  for (let i = 0; i < itemCount; i++) {
    scanMinIdx = i;
    while (multiStartPtr < multiTileIndices.length && multiTileIndices[multiStartPtr] < i) {
      multiStartPtr++;
    }
    if (topoState[i] === 0) visitItem(i);
  }

  // Ground-level connected oil puddles (drawn before sceneItems so pumps, belts, and couriers sit on top)
  const visibleOilEntries: Array<{ tile: Tile; sx: number; sy: number }> = [];
  for (const entry of visibleEntries) {
    const t = entry.tile;
    const isOilPumpTile = Boolean(t.buildingId && state.buildings[t.buildingId]?.defId === 'oil_pump');
    if (!isOilPumpTile && (t.deposit !== 'oil' || t.depositAmount <= 0)) continue;
    if (t.buildingId && !isOilPumpTile) continue;
    visibleOilEntries.push({ tile: t, sx: entry.sx, sy: entry.sy });
  }
  drawConnectedOilPuddles(ctx, visibleOilEntries, state, rot, z, timeSec);

  for (const idx of drawOrder) {
    const item = sceneItems[idx];
    if(item.kind==='building' || item.kind==='bridge') {
      const currentDef=BUILDINGS[item.b.defId];
      const short=currentDef && (currentDef.isBelt || currentDef.isRoad);
      if(short && (item.sx < -38*z || item.sx>viewW+38*z || item.sy < -24*z || item.sy>viewH+42*z))continue;
    }
    if (item.kind === 'deposit') {
      drawDepositVisual(ctx, item.sx, item.sy, z, item.tile, timeSec);
    } else if (item.kind === 'platform') {
      drawPilePlatform(
        ctx,
        item.sx,
        item.sy,
        item.wy,
        z,
        item.b,
        input.selectedBuildingId === item.b.id,
        camera,
        state,
        viewW,
        viewH
      );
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
      if (input.showBottlenecks) {
        drawBeltJamHeadBadge(
          ctx,
          item.sx,
          item.sy,
          z,
          item.b,
          state,
          input.warningHitboxes,
          input.highlightedWarningBuildingId
        );
      }
    } else {
      drawCourierCitizen(ctx, item.c, item.sx, item.sy, z, camera, state, viewW, viewH);
    }
  }

  if (input.overlayMode === 'power') {
    for (const entry of visibleEntries) {
      const { tile } = entry;
      if (!tile.powerLineId) continue;
      const pPos = gridToScreen(tile.x, tile.y, getEffectiveTileElevation(state, tile.x, tile.y), camera, state, viewW, viewH);
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = Math.max(2, 3 * z);
      ctx.beginPath();
      ctx.arc(pPos.sx, pPos.sy - 2 * z, 3.5 * z, 0, Math.PI * 2);
      ctx.fillStyle = '#E5B756';
      ctx.fill();
      ctx.stroke();
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const nb = getTile(state, tile.x + dx, tile.y + dy);
        if (nb && nb.powerLineId) {
          const npos = gridToScreen(nb.x, nb.y, getEffectiveTileElevation(state, nb.x, nb.y), camera, state, viewW, viewH);
          ctx.strokeStyle = '#E5B756';
          ctx.lineWidth = Math.max(1.8, 2.6 * z);
          ctx.beginPath();
          ctx.moveTo(pPos.sx, pPos.sy - 2 * z);
          ctx.lineTo(npos.sx, npos.sy - 2 * z);
          ctx.stroke();
        }
      }
    }
  }

  // Pass 2.5: Subterranean Underground Belt & Sales Tunnel X-Ray Cutaway
  const showAllSubterranean =
    input.overlayMode === 'logistics' ||
    input.overlayMode === 'underground' ||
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

  // Underground Sales Tunnel corridor + Sales Depot visualization
  const showAllSalesTunnels =
    input.overlayMode === 'underground' ||
    input.overlayMode === 'logistics' ||
    input.activeBuildDefId === 'sales_tunnel';
  const dirVecs: Record<Direction, [number, number]> = {
    0: [0, -1],
    1: [1, 0],
    2: [0, 1],
    3: [-1, 0],
  };
  for (const b of layoutCache.salesTunnels) {
    const isTunnelSelected = input.selectedBuildingId === b.id;
    const connectedStation = findConnectedStationForTunnel(state, b);
    const isStationSelected = Boolean(connectedStation && input.selectedBuildingId === connectedStation.id);
    if (!showAllSalesTunnels && !isTunnelSelected && !isStationSelected) continue;

    const doorDir = getTunnelDoorDirection(state, b);
    const [fx, fy] = dirVecs[doorDir];
    const inDx = -fx;
    const inDy = -fy;
    const { portalTile } = getSalesTunnelTrackTiles(b);
    const startTile = getTile(state, portalTile.x, portalTile.y);
    const baseElev = startTile ? startTile.elevation : 3;
    const pPortal = gridToScreen(portalTile.x, portalTile.y, baseElev, camera, state, viewW, viewH);
    const pDepot = gridToScreen(portalTile.x + inDx * 3.6, portalTile.y + inDy * 3.6, baseElev - 1.1, camera, state, viewW, viewH);

    ctx.save();
    // Translucent underground corridor
    ctx.strokeStyle = 'rgba(23, 29, 36, 0.72)';
    ctx.lineWidth = Math.max(12, 18 * z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pPortal.sx, pPortal.sy + 2 * z);
    ctx.lineTo(pDepot.sx, pDepot.sy);
    ctx.stroke();

    // Dashed subterranean rail line
    ctx.strokeStyle = '#C49A57';
    ctx.lineWidth = Math.max(1.8, 2.3 * z);
    ctx.setLineDash([5 * z, 4 * z]);
    ctx.lineDashOffset = -((timeSec * 16) % (9 * z));
    ctx.beginPath();
    ctx.moveTo(pPortal.sx, pPortal.sy + 2 * z);
    ctx.lineTo(pDepot.sx, pDepot.sy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Underground Säljdepå terminal node
    const trainSellingHere = Object.values(state.trains).find(
      (tr) => tr.targetTunnelId === b.id && tr.cyclePhase === 'at_depot'
    );
    const boxW = Math.max(46, 54 * z);
    const boxH = Math.max(18, 20 * z);
    ctx.fillStyle = trainSellingHere ? 'rgba(36, 46, 56, 0.94)' : 'rgba(23, 29, 36, 0.88)';
    ctx.strokeStyle = trainSellingHere ? '#86B88A' : '#C49A57';
    ctx.lineWidth = Math.max(1.2, 1.5 * z);
    ctx.beginPath();
    ctx.roundRect(pDepot.sx - boxW * 0.5, pDepot.sy - boxH * 0.5, boxW, boxH, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = trainSellingHere ? '#86B88A' : '#E5E9EC';
    ctx.font = `600 ${Math.max(8, Math.round(8.5 * z))}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SÄLJDEPÅ', pDepot.sx, pDepot.sy - (trainSellingHere ? 3.5 * z : 0));

    if (trainSellingHere) {
      ctx.fillStyle = '#C49A57';
      ctx.font = `500 ${Math.max(7, Math.round(7.5 * z))}px "IBM Plex Mono", monospace`;
      ctx.fillText(`${Math.ceil(trainSellingHere.waitTimer)}s`, pDepot.sx, pDepot.sy + 5.5 * z);
    }
    ctx.restore();
  }

  // Pass 3: 5x1 Freight Trains (1 Heavy Steam Locomotive + 4 Detailed Cargo Wagons)
  for (const train of Object.values(state.trains)) {
    if (train.cyclePhase === 'at_depot') continue;

    let dirGx = 0;
    let dirGy = 0;
    if (train.path && train.path.length > 1) {
      const idx = Math.min(train.pathIndex, train.path.length - 2);
      const cur = train.path[idx];
      const nxt = train.path[idx + 1];
      dirGx = nxt.x - cur.x;
      dirGy = nxt.y - cur.y;
    } else if (train.homeStationId && state.buildings[train.homeStationId]) {
      const st = state.buildings[train.homeStationId];
      if (st.rotation === 1) {
        dirGx = 0;
        dirGy = 1;
      } else if (st.rotation === 2) {
        dirGx = -1;
        dirGy = 0;
      } else if (st.rotation === 3) {
        dirGx = 0;
        dirGy = -1;
      } else {
        dirGx = 1;
        dirGy = 0;
      }
    }
    if (dirGx === 0 && dirGy === 0) {
      dirGx = 1;
      dirGy = 0;
    }

    const activeTunnel =
      (train.cyclePhase === 'entering_tunnel' || train.cyclePhase === 'leaving_tunnel') &&
      train.targetTunnelId
        ? state.buildings[train.targetTunnelId]
        : null;
    if (activeTunnel) {
      const dDir = getTunnelDoorDirection(state, activeTunnel);
      const [fx, fy] = dirVecs[dDir];
      if (train.cyclePhase === 'entering_tunnel') {
        dirGx = -fx;
        dirGy = -fy;
      } else {
        dirGx = fx;
        dirGy = fy;
      }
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
      if (totalProg >= train.path.length - 1) {
        const pPrev = train.path[train.path.length - 2];
        const pLast = train.path[train.path.length - 1];
        const dx = pLast.x - pPrev.x;
        const dy = pLast.y - pPrev.y;
        const extra = totalProg - (train.path.length - 1);
        return {
          gx: pLast.x + dx * extra,
          gy: pLast.y + dy * extra,
          dirX: dx,
          dirY: dy,
        };
      }
      const seg = Math.floor(totalProg);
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

    const getTunnelUnitAlpha = (unitOffsetTiles: number): number => {
      if (!activeTunnel) return 1;
      const prog = train.tunnelProgress ?? 0;
      const depthIntoPortal = prog * 3.8 - unitOffsetTiles * 0.72;
      if (depthIntoPortal <= 0.15) return 1;
      return Math.max(0, Math.min(1, 1 - (depthIntoPortal - 0.15) * 1.1));
    };

    const sampleTrainWithTunnel = (offsetTiles: number): { gx: number; gy: number; dirX: number; dirY: number } => {
      if (activeTunnel) {
        const dDir = getTunnelDoorDirection(state, activeTunnel);
        const [fx, fy] = dirVecs[dDir];
        const { portalTile } = getSalesTunnelTrackTiles(activeTunnel);
        const prog = train.tunnelProgress ?? 0;
        const travel = (prog - 0.15) * 2.2 - offsetTiles;
        const sign = train.cyclePhase === 'entering_tunnel' ? 1 : -1;
        return {
          gx: portalTile.x - fx * travel * sign,
          gy: portalTile.y - fy * travel * sign,
          dirX: dirGx,
          dirY: dirGy,
        };
      }
      return sampleTrainPath(offsetTiles);
    };

    interface TrainUnitBasis {
      unitIdx: number;
      offset: number;
      alpha: number;
      sx: number;
      sy: number;
      fx: number;
      fy: number;
      rx: number;
      ry: number;
      depth: number;
    }

    const computeUnitBasis = (unitIdx: number, offset: number): TrainUnitBasis | null => {
      const alpha = getTunnelUnitAlpha(offset);
      if (alpha <= 0.02) return null;

      // Two-bogie sampling gives smooth pivoting around 90-degree track curves
      const frontS = sampleTrainWithTunnel(offset - 0.30);
      const rearS = sampleTrainWithTunnel(offset + 0.30);
      const cx = (frontS.gx + rearS.gx) * 0.5;
      const cy = (frontS.gy + rearS.gy) * 0.5;
      let dx = frontS.gx - rearS.gx;
      let dy = frontS.gy - rearS.gy;
      const dLen = Math.hypot(dx, dy);
      if (dLen > 0.001) {
        dx /= dLen;
        dy /= dLen;
      } else {
        const midS = sampleTrainWithTunnel(offset);
        const mLen = Math.hypot(midS.dirX, midS.dirY) || 1;
        dx = midS.dirX / mLen;
        dy = midS.dirY / mLen;
      }

      const elev = getInterpolatedElevation(state, cx, cy);
      const p0 = gridToScreen(cx, cy, elev, camera, state, viewW, viewH);
      const pFwd = gridToScreen(cx + dx, cy + dy, elev, camera, state, viewW, viewH);
      const pRight = gridToScreen(cx - dy, cy + dx, elev, camera, state, viewW, viewH);

      return {
        unitIdx,
        offset,
        alpha,
        sx: p0.sx,
        sy: p0.sy - 0.9 * z,
        fx: pFwd.sx - p0.sx,
        fy: pFwd.sy - p0.sy,
        rx: pRight.sx - p0.sx,
        ry: pRight.sy - p0.sy,
        depth: p0.sy,
      };
    };

    // Helper: projects train-local (u along track in tiles, v across track in tiles, e up in px) to screen
    const isoTrainPt = (b: TrainUnitBasis, u: number, v: number, e: number) => ({
      x: b.sx + b.fx * u + b.rx * v,
      y: b.sy + b.fy * u + b.ry * v - e * z,
    });

    const drawTrainPoly = (pts: { x: number; y: number }[], fill: string, stroke = '#14181D', lw = 0.75) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(0.55, lw * z);
        ctx.stroke();
      }
    };

    const drawIsoBox = (
      b: TrainUnitBasis,
      u0: number,
      u1: number,
      v0: number,
      v1: number,
      e0: number,
      e1: number,
      topCol: string,
      sideACol?: string,
      sideBCol?: string,
      strokeCol = '#14181D'
    ) => {
      const b00 = isoTrainPt(b, u0, v0, e0);
      const b10 = isoTrainPt(b, u1, v0, e0);
      const b11 = isoTrainPt(b, u1, v1, e0);
      const b01 = isoTrainPt(b, u0, v1, e0);
      const t00 = isoTrainPt(b, u0, v0, e1);
      const t10 = isoTrainPt(b, u1, v0, e1);
      const t11 = isoTrainPt(b, u1, v1, e1);
      const t01 = isoTrainPt(b, u0, v1, e1);

      const uNormalX = b.fy >= 0 ? b.fx : -b.fx;
      const vNormalX = b.ry >= 0 ? b.rx : -b.rx;
      const autoUCol = sideACol || shadeHex(topCol, uNormalX >= 0 ? -0.26 : -0.10);
      const autoVCol = sideBCol || shadeHex(topCol, vNormalX >= 0 ? -0.26 : -0.10);

      if (b.fy >= 0) {
        drawTrainPoly([b10, b11, t11, t10], autoUCol, strokeCol);
      } else {
        drawTrainPoly([b00, b01, t01, t00], autoUCol, strokeCol);
      }
      if (b.ry >= 0) {
        drawTrainPoly([b01, b11, t11, t01], autoVCol, strokeCol);
      } else {
        drawTrainPoly([b00, b10, t10, t00], autoVCol, strokeCol);
      }
      drawTrainPoly([t00, t10, t11, t01], topCol, strokeCol);
    };

    // Draw flanged railway wheels sitting directly on the steel rails (v = ±0.129)
    const drawBogieWheels = (b: TrainUnitBasis, uOffsets: number[], wheelR = 1.9, hubColor = '#2B323A') => {
      const vRail = 0.129;
      for (const wu of uOffsets) {
        for (const side of [-1, 1] as const) {
          const wp = isoTrainPt(b, wu, side * vRail, wheelR * 0.72);
          ctx.fillStyle = '#191E24';
          ctx.beginPath();
          ctx.ellipse(wp.x, wp.y, wheelR * z, wheelR * 0.88 * z, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#9BA8B5';
          ctx.lineWidth = Math.max(0.7, 1.0 * z);
          ctx.stroke();
          ctx.fillStyle = hubColor;
          ctx.beginPath();
          ctx.arc(wp.x, wp.y, Math.max(0.6, wheelR * 0.45 * z), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const unitStep = 0.98;
    const totalUnits = 5; // 1 locomotive (index 0) + 4 cargo wagons (indices 1..4) => 5x1 tiles
    const unitList: TrainUnitBasis[] = [];
    for (let idx = 0; idx < totalUnits; idx++) {
      const u = computeUnitBasis(idx, idx * unitStep);
      if (u) unitList.push(u);
    }

    // Draw couplers between consecutive units (behind upper bodies)
    for (let idx = 1; idx < totalUnits; idx++) {
      const rearU = unitList.find((u) => u.unitIdx === idx);
      const frontU = unitList.find((u) => u.unitIdx === idx - 1);
      if (!rearU || !frontU) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(rearU.alpha, frontU.alpha);
      const pA = isoTrainPt(rearU, 0.44, 0, 2.0);
      const pB = isoTrainPt(frontU, -0.44, 0, 2.0);
      ctx.strokeStyle = '#1D2228';
      ctx.lineWidth = Math.max(1.8, 2.5 * z);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
      ctx.strokeStyle = '#6E7882';
      ctx.lineWidth = Math.max(0.8, 1.1 * z);
      ctx.stroke();
      ctx.restore();
    }

    // Sort all 5 train units back-to-front by screen Y depth
    unitList.sort((a, b) => a.depth - b.depth);

    const cargoTotal = getTrainCargoTotal(train);
    const hasCargo = cargoTotal > 0;
    const wheelPhase = train.state === 'moving' ? timeSec * 12 : 0;

    for (const ub of unitList) {
      ctx.save();
      ctx.globalAlpha = ub.alpha;

      if (input.trainHitboxes) {
        input.trainHitboxes.push({
          trainId: train.id,
          x: ub.sx,
          y: ub.sy - 5 * z,
          r: Math.max(12, 16 * z),
        });
      }

      if (input.selectedTrainId === train.id) {
        ctx.strokeStyle = '#F5C969';
        ctx.lineWidth = Math.max(1.5, 2.0 * z);
        ctx.beginPath();
        ctx.ellipse(ub.sx, ub.sy + 0.5 * z, 18 * z, 9.5 * z, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (ub.unitIdx === 0) {
        // ============================================================
        // UNIT 0: HEAVY EXPRESS INDUSTRIAL STEAM LOCOMOTIVE (~1.0 tile)
        // ============================================================
        // Ground shadow under locomotive
        ctx.fillStyle = 'rgba(10, 12, 16, 0.36)';
        const sh = [
          isoTrainPt(ub, -0.47, -0.20, 0),
          isoTrainPt(ub, 0.50, -0.20, 0),
          isoTrainPt(ub, 0.50, 0.20, 0),
          isoTrainPt(ub, -0.47, 0.20, 0),
        ];
        drawTrainPoly(sh, 'rgba(10, 12, 16, 0.36)', '');

        // Slatted iron cowcatcher / front pilot wedge (u = +0.43..+0.53)
        const cowL = isoTrainPt(ub, 0.43, -0.155, 1.0);
        const cowR = isoTrainPt(ub, 0.43, 0.155, 1.0);
        const cowTopL = isoTrainPt(ub, 0.43, -0.155, 3.2);
        const cowTopR = isoTrainPt(ub, 0.43, 0.155, 3.2);
        const cowTipB = isoTrainPt(ub, 0.53, 0, 0.8);
        const cowTipT = isoTrainPt(ub, 0.49, 0, 2.6);
        if (ub.ry >= 0) {
          drawTrainPoly([cowR, cowTipB, cowTipT, cowTopR], '#252B33', '#12161A');
        } else {
          drawTrainPoly([cowL, cowTipB, cowTipT, cowTopL], '#2E353E', '#12161A');
        }
        drawTrainPoly([cowTopL, cowTopR, cowTipT], '#3A434E', '#C49A57', 0.9);

        // Driving wheels (crimson spokes + steel tires)
        drawBogieWheels(ub, [-0.32, -0.06, 0.16, 0.36], 2.1, '#9E3D34');

        // Cast-iron main chassis + running footplate
        drawIsoBox(ub, -0.45, 0.44, -0.165, 0.165, 1.6, 3.6, '#2D343E', '#1D2229', '#161A20');
        // Crimson & brass trim stripe along running board
        drawIsoBox(ub, -0.45, 0.44, -0.172, 0.172, 3.3, 4.1, '#9C3B32');

        // Front steam cylinders + animated steel coupling side-rod
        drawIsoBox(ub, 0.24, 0.39, -0.185, -0.13, 1.8, 4.4, '#47525E');
        drawIsoBox(ub, 0.24, 0.39, 0.13, 0.185, 1.8, 4.4, '#47525E');
        const rodSide: -1 | 1 = ub.ry >= 0 ? 1 : -1;
        const rodPulse = Math.sin(wheelPhase) * 0.7 * z;
        const rA = isoTrainPt(ub, -0.32, rodSide * 0.148, 1.8);
        const rB = isoTrainPt(ub, 0.34, rodSide * 0.148, 1.8);
        ctx.strokeStyle = '#D0DBE5';
        ctx.lineWidth = Math.max(1.2, 1.6 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y + rodPulse);
        ctx.lineTo(rB.x, rB.y + rodPulse);
        ctx.stroke();

        // Multi-tiered Gunmetal Iron Boiler (stepped cylindrical silhouette)
        drawIsoBox(ub, -0.10, 0.41, -0.125, 0.125, 4.1, 9.2, '#434E59', '#2A323A', '#1E242B');
        drawIsoBox(ub, -0.10, 0.41, -0.085, 0.085, 9.2, 10.8, '#53606E', '#353E47', '#262D34');

        // 3 Gleaming Brass Boiler Straps
        for (const bu of [0.02, 0.17, 0.31]) {
          drawIsoBox(ub, bu - 0.015, bu + 0.015, -0.129, 0.129, 4.2, 9.3, '#E5B756', '#C49A57', '#9A743B');
          drawIsoBox(ub, bu - 0.015, bu + 0.015, -0.089, 0.089, 9.3, 10.95, '#F0C76B', '#C49A57', '#9A743B');
        }

        // Front Smokebox Collar & Number Plate
        drawIsoBox(ub, 0.38, 0.425, -0.13, 0.13, 4.1, 9.4, '#242930', '#181C21', '#111418');
        // Brass Steam Dome & Iron Sand Dome
        drawIsoBox(ub, 0.08, 0.17, -0.048, 0.048, 10.8, 13.0, '#F0C76B', '#C49A57', '#9A743B');
        drawIsoBox(ub, 0.21, 0.28, -0.042, 0.042, 10.8, 12.4, '#4E5A66');

        // Tall Flared Smokestack + Brass Rim + Steam Puffs
        drawIsoBox(ub, 0.32, 0.39, -0.04, 0.04, 10.8, 16.0, '#1D2228', '#14171C', '#0E1014');
        drawIsoBox(ub, 0.31, 0.40, -0.05, 0.05, 16.0, 17.2, '#F0C76B', '#C49A57', '#9A743B');

        const puffCount = !showParticlesAndSmoke ? 0 : input.fewerParticles ? 1 : train.state === 'moving' ? 4 : 2;
        for (let p = 0; p < puffCount; p++) {
          const speedRate = train.state === 'moving' ? 2.4 : 0.7;
          const ph = ((p + timeSec * speedRate) / puffCount) % 1;
          const driftBack = train.state === 'moving' ? ph * 0.55 : ph * 0.12;
          const puffWorld = isoTrainPt(ub, 0.355 - driftBack, Math.sin(timeSec * 3 + p) * 0.04, 18.2 + ph * 16);
          const puffRad = (train.state === 'moving' ? 2.8 + ph * 5.8 : 1.8 + ph * 2.8) * z;
          ctx.fillStyle = `rgba(235, 240, 245, ${Math.max(0, (train.state === 'moving' ? 0.62 : 0.32) - ph * 0.58)})`;
          ctx.beginPath();
          ctx.arc(puffWorld.x, puffWorld.y, puffRad, 0, Math.PI * 2);
          ctx.fill();
        }

        // Grand Heritage Crimson-Umber Engineer Cab + Coal Tender Back
        drawIsoBox(ub, -0.44, -0.10, -0.165, 0.165, 4.1, 12.6, '#8F3C34', '#6E2D26', '#52201B');
        // Warm glowing cab side window
        const winSide: -1 | 1 = ub.ry >= 0 ? 1 : -1;
        const w0 = isoTrainPt(ub, -0.30, winSide * 0.168, 7.6);
        const w1 = isoTrainPt(ub, -0.15, winSide * 0.168, 7.6);
        const w2 = isoTrainPt(ub, -0.15, winSide * 0.168, 11.2);
        const w3 = isoTrainPt(ub, -0.30, winSide * 0.168, 11.2);
        drawTrainPoly([w0, w1, w2, w3], '#FFE082', '#C49A57', 0.8);

        // Overhanging Dark Slate Cab Roof + Ventilator Hatch
        drawIsoBox(ub, -0.47, -0.07, -0.18, 0.18, 12.6, 14.2, '#3D4752', '#2B333B', '#1F252C');
        drawIsoBox(ub, -0.34, -0.20, -0.08, 0.08, 14.2, 15.2, '#4E5A66');

        // Brass Headlamp + Golden Beam on Smokebox Front
        const lampPos = isoTrainPt(ub, 0.43, 0, 9.8);
        const beamL = isoTrainPt(ub, 1.15, -0.22, 1.2);
        const beamR = isoTrainPt(ub, 1.15, 0.22, 1.2);
        ctx.fillStyle = 'rgba(255, 234, 165, 0.24)';
        ctx.beginPath();
        ctx.moveTo(lampPos.x, lampPos.y);
        ctx.lineTo(beamL.x, beamL.y);
        ctx.lineTo(beamR.x, beamR.y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FFE89E';
        ctx.beginPath();
        ctx.arc(lampPos.x, lampPos.y, Math.max(1.5, 2.3 * z), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(0.8, 1.0 * z);
        ctx.stroke();
      } else {
        // ============================================================
        // UNITS 1..4: FOUR DISTINCT CARGO WAGONS (~1.0 tile each)
        // ============================================================
        // Ground shadow under wagon
        const sh = [
          isoTrainPt(ub, -0.45, -0.18, 0),
          isoTrainPt(ub, 0.45, -0.18, 0),
          isoTrainPt(ub, 0.45, 0.18, 0),
          isoTrainPt(ub, -0.45, 0.18, 0),
        ];
        drawTrainPoly(sh, 'rgba(10, 12, 16, 0.34)', '');

        // Dual 2-axle bogies + flanged steel wheels directly on rails
        drawBogieWheels(ub, [-0.32, -0.18, 0.18, 0.32], 1.75, '#7A8694');

        // Heavy steel chassis deck with end buffer beams
        drawIsoBox(ub, -0.44, 0.44, -0.155, 0.155, 1.5, 3.2, '#313942', '#20262D', '#171C21');
        drawIsoBox(ub, -0.455, -0.42, -0.16, 0.16, 1.5, 3.4, '#8F4238');
        drawIsoBox(ub, 0.42, 0.455, -0.16, 0.16, 1.5, 3.4, '#8F4238');

        if (ub.unitIdx === 1) {
          // --- CARGO WAGON 1: Coal & Iron Ore Gondola Hopper ---
          drawIsoBox(ub, -0.42, 0.42, -0.15, 0.15, 3.2, 8.6, '#505B66', '#3A434D', '#293038');
          // Structural vertical side ribs & brass nameplate
          for (const ru of [-0.26, 0, 0.26]) {
            drawIsoBox(ub, ru - 0.02, ru + 0.02, -0.158, 0.158, 3.2, 8.7, '#64717D');
          }
          // Inner coal/ore cargo bed (fuller & richer when loaded!)
          drawIsoBox(ub, -0.37, 0.37, -0.115, 0.115, 8.4, hasCargo ? 9.8 : 8.7, '#2A2523', '#1E1A18', '#151210');
          if (hasCargo) {
            drawIsoBox(ub, -0.26, 0.26, -0.075, 0.075, 9.8, 11.2, '#3D3633', '#2B2624', '#1F1B1A');
            drawIsoBox(ub, -0.12, 0.14, -0.04, 0.04, 11.2, 12.1, '#544B46');
          }
        } else if (ub.unitIdx === 2) {
          // --- CARGO WAGON 2: Flatbed Freight Wagon (Crates, Barrels & Tarpaulin) ---
          // Hardwood planked deck + low side stakes
          drawIsoBox(ub, -0.43, 0.43, -0.152, 0.152, 3.2, 4.1, '#855E3F', '#61432B', '#4A321F');
          for (const su of [-0.34, -0.12, 0.12, 0.34]) {
            drawIsoBox(ub, su - 0.015, su + 0.015, -0.158, -0.135, 3.6, 6.2, '#454E59');
            drawIsoBox(ub, su - 0.015, su + 0.015, 0.135, 0.158, 3.6, 6.2, '#454E59');
          }
          // Stacked Freight Crates, Steel Drums & Tarpaulin Bundle
          drawIsoBox(ub, -0.36, -0.08, -0.11, 0.11, 4.1, 9.2, '#C49A57', '#A67D42', '#7D5D2F');
          drawIsoBox(ub, -0.03, 0.22, -0.11, 0.03, 4.1, 8.6, '#506B58', '#3B5242', '#2B3D30');
          drawIsoBox(ub, -0.01, 0.18, 0.04, 0.12, 4.1, 7.9, '#5C778F', '#43586B', '#314252');
          drawIsoBox(ub, 0.24, 0.39, -0.09, 0.09, 4.1, 7.6, '#B88346', '#946735', '#6E4B25');
          if (hasCargo) {
            // Extra upper secured crate when loaded
            drawIsoBox(ub, -0.28, -0.10, -0.07, 0.07, 9.2, 11.8, '#D9AF68', '#B38945', '#876531');
          }
        } else if (ub.unitIdx === 3) {
          // --- CARGO WAGON 3: Pressurized Steel Tanker Car ---
          // Cradle bolsters
          drawIsoBox(ub, -0.34, -0.26, -0.13, 0.13, 3.2, 4.6, '#2D343E');
          drawIsoBox(ub, 0.26, 0.34, -0.13, 0.13, 3.2, 4.6, '#2D343E');
          // Stepped slate-steel pressurized barrel
          drawIsoBox(ub, -0.40, 0.40, -0.13, 0.13, 4.0, 9.4, '#5E758A', '#455869', '#32404D');
          drawIsoBox(ub, -0.39, 0.39, -0.09, 0.09, 9.4, 11.0, '#728B9E', '#526778', '#3C4D5C');
          // Twin amber-brass hazard bands
          for (const hu of [-0.17, 0.17]) {
            drawIsoBox(ub, hu - 0.025, hu + 0.025, -0.134, 0.134, 4.1, 9.5, '#E5B756', '#C49A57', '#9A743B');
            drawIsoBox(ub, hu - 0.025, hu + 0.025, -0.094, 0.094, 9.5, 11.15, '#F0C76B', '#C49A57', '#9A743B');
          }
          // Top pressure dome + safety valve
          drawIsoBox(ub, -0.06, 0.06, -0.048, 0.048, 11.0, 12.8, '#859EB3', '#5C7285', '#445666');
        } else {
          // --- CARGO WAGON 4 (REAR): Covered Freight Boxcar & Tail Lantern ---
          drawIsoBox(ub, -0.42, 0.42, -0.15, 0.15, 3.2, 10.6, '#965441', '#784131', '#592E22');
          // Central sliding steel freight door
          drawIsoBox(ub, -0.13, 0.13, -0.157, 0.157, 3.5, 9.8, '#5E6975', '#475059', '#343B42');
          // Horizontal brass trim & overhanging peaked slate roof
          drawIsoBox(ub, -0.44, 0.44, -0.165, 0.165, 10.6, 12.0, '#3D4752', '#2B333B', '#1F252C');
          drawIsoBox(ub, -0.43, 0.43, -0.06, 0.06, 12.0, 12.8, '#55616E');
          // Glowing red/amber rear marker lantern
          const tailPos = isoTrainPt(ub, -0.44, 0, 8.6);
          ctx.fillStyle = '#E85D4A';
          ctx.beginPath();
          ctx.arc(tailPos.x, tailPos.y, Math.max(1.2, 1.8 * z), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#14181D';
          ctx.lineWidth = Math.max(0.6, 0.8 * z);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  // Pass 4: Utility Overlays (Power / Water coverage circles)
  if (input.overlayMode === 'power' || input.overlayMode === 'water') {
    for (const b of layoutCache.utilityRangeBuildings) {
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

  // Pass 4.5: Station <-> Sales Tunnel Connection Highlight
  const selBuilding = input.selectedBuildingId ? state.buildings[input.selectedBuildingId] : null;
  if (
    input.overlayMode === 'logistics' ||
    input.overlayMode === 'underground' ||
    selBuilding?.defId === 'train_station' ||
    selBuilding?.defId === 'sales_tunnel'
  ) {
    for (const st of layoutCache.trainStations) {
      const tr = getStationTrain(state, st.id);
      const conn = findConnectedSalesTunnel(state, st, tr?.targetTunnelId);
      if (!conn || conn.path.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(1.6, 2.2 * z);
      ctx.setLineDash([6 * z, 4 * z]);
      ctx.lineDashOffset = -((timeSec * 22) % (10 * z));
      ctx.beginPath();
      for (let idx = 0; idx < conn.path.length; idx++) {
        const pt = conn.path[idx];
        const t = getTile(state, pt.x, pt.y);
        const pos = gridToScreen(pt.x, pt.y, t ? t.elevation : 3, camera, state, viewW, viewH);
        if (idx === 0) ctx.moveTo(pos.sx, pos.sy - 2 * z);
        else ctx.lineTo(pos.sx, pos.sy - 2 * z);
      }
      ctx.stroke();
      ctx.setLineDash([]);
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
      // Show the exact purchase rectangle on hover. At rest, stop the
      // dashed boundary at the shore instead of outlining open water.
      if (isHovered) {
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.lineTo(p3.sx, p3.sy);
        ctx.closePath();
      } else {
        const border = (a: typeof p0, b: typeof p0, start: number, stride: number, count: number) => {
          const dx = (b.sx - a.sx) / count;
          const dy = (b.sy - a.sy) / count;
          let from = 0;
          for (let i = 0; i <= count; i++) {
            if (i < count && state.tiles[start + i * stride].biome !== 'water') continue;
            if (i > from) {
              ctx.moveTo(a.sx + from * dx, a.sy + from * dy);
              ctx.lineTo(a.sx + i * dx, a.sy + i * dy);
            }
            from = i + 1;
          }
        };
        const first = plot.y * width + plot.x;
        border(p0, p1, first, 1, plot.w);
        border(p3, p2, first + (plot.h - 1) * width, 1, plot.w);
        border(p0, p3, first, width, plot.h);
        border(p1, p2, first + plot.w - 1, width, plot.h);
      }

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

  // Highlight the actual rotated footprint, including roads, rails and platforms.
  if(input.selectedBuildingId && !input.activeBuildDefId) {
    const b=state.buildings[input.selectedBuildingId];
    const def=b && BUILDINGS[b.defId];
    if(def){
      const {w,h}=getRotatedFootprint(def,b.rotation);
      const elev=getEffectiveTileElevation(state,b.x,b.y);
      ctx.save();
      ctx.beginPath();
      for(const [u,v] of [[0,0],[w,0],[w,h],[0,h]]){
        const {sx,sy}=gridToScreen(b.x+u-.5,b.y+v-.5,elev,camera,state,viewW,viewH);
        ctx.lineTo(sx,sy);
      }
      ctx.closePath();
      ctx.lineJoin='round';
      ctx.lineWidth=5;
      ctx.strokeStyle='#14213d88';
      ctx.stroke();
      ctx.lineWidth=2.3;
      ctx.strokeStyle=palette.amber;
      ctx.stroke();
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
          const check = validatePlacement(state, input.activeBuildDefId, gx, gy, input.buildRotation, input.relocatingBuildingId || undefined);
          const { w, h } = getRotatedFootprint(def, input.buildRotation);
          const wwTiles = def.id === 'water_wheel' ? getWaterWheelTiles(gx, gy, input.buildRotation) : null;
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              const tx = gx + dx;
              const ty = gy + dy;
              const ft = getTile(state, tx, ty);
              const isWheelTile = wwTiles !== null && tx === wwTiles.wheel.x && ty === wwTiles.wheel.y;
              const tileDrawElev = def.isPlatform || isWheelTile
                ? (ft ? ft.elevation : tile.elevation)
                : getEffectiveTileElevation(state, tx, ty);
              const pos = gridToScreen(
                tx,
                ty,
                tileDrawElev,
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
              if (check.valid) {
                ctx.fillStyle = isWheelTile ? 'rgba(92, 164, 214, 0.42)' : 'rgba(52, 168, 103, 0.38)';
                ctx.strokeStyle = isWheelTile ? palette.blue : palette.green;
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
          if (def.isPlatform) {
            const ghostPlatElev = computePlatformElevation(state, gx, gy);
            const ghostDeckPos = gridToScreen(gx, gy, ghostPlatElev, camera, state, viewW, viewH);
            const ghostWaterPos = gridToScreen(gx, gy, tile.elevation, camera, state, viewW, viewH);
            const ghostPlatform: BuildingInstance = {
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
              storageLimit: 0,
              status: 'running',
              efficiency: 1,
              hasPower: true,
              hasWater: true,
              assignedWorkers: 0,
              producedTotal: 0,
              producedLastMin: 0,
              consumedLastMin: 0,
              idleTicks: 0,
              activeTicks: 0,
              beltItems: [],
              platformElevation: ghostPlatElev,
            };
            ctx.save();
            ctx.globalAlpha = 0.65;
            drawPilePlatform(
              ctx,
              ghostDeckPos.sx,
              ghostDeckPos.sy,
              ghostWaterPos.sy,
              z,
              ghostPlatform,
              false,
              camera,
              state,
              viewW,
              viewH
            );
            ctx.restore();
          } else if (!def.isPowerLine && !def.isWaterPipe) {
            const ghostPos = gridToScreen(
              gx + (w - 1) * 0.5,
              gy + (h - 1) * 0.5,
              getEffectiveTileElevation(state, gx, gy),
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
            if(input.relocatingBuildingId){
              const original=state.buildings[input.relocatingBuildingId];
              if(original) {
                ghostInstance.level=original.level;
                ghostInstance.recipeId=original.recipeId;
                ghostInstance.status=original.status;
              }
            }
            const ghostWwPos =
              def.id === 'water_wheel'
                ? computeWaterWheelScreenCoords(ghostInstance, state, camera, viewW, viewH)
                : def.id === 'water_pump'
                ? computeWaterPumpScreenCoords(ghostInstance, state, camera, viewW, viewH)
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
          if(def.isBelt) {
            const {sx,sy}=gridToScreen(gx,gy,getEffectiveTileElevation(state,gx,gy),camera,state,viewW,viewH);
            const out=(input.buildRotation+rot)%4;
            const incoming=(out+(def.id==='conveyor_belt_ltr'?3:def.id==='conveyor_belt_rtl'?1:2))%4;
            const ports=[incoming,out];
            if(def.id==='splitter'||def.id==='filter_belt')ports.push((out+1)%4,(out+3)%4);
            ctx.save();
            ports.forEach((dir,index)=>{
              const [vx,vy]=EDGE_MID_VEC[dir as Direction];
              ctx.save();
              ctx.translate(sx+vx*z*1.22,sy+vy*z*1.22);
              ctx.rotate(Math.atan2(vy,vx)+(index===0?Math.PI:0));
              ctx.fillStyle=check.valid?(index===0?palette.blue:palette.amber):palette.red;
              ctx.strokeStyle=palette.ink;
              ctx.lineWidth=1.5;
              ctx.beginPath();
              ctx.arc(0,0,6.6,0,Math.PI*2);
              ctx.fill();
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(-2,-3);
              ctx.lineTo(2,0);
              ctx.lineTo(-2,3);
              ctx.stroke();
              ctx.restore();
            });
            ctx.restore();
          }
        }
      } else {
        const pos = gridToScreen(gx, gy, getEffectiveTileElevation(state, gx, gy), camera, state, viewW, viewH);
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
    const dragDef = input.activeBuildDefId ? BUILDINGS[input.activeBuildDefId] : null;
    const steps = input.dragPreview.steps;
    for (let sIdx = 0; sIdx < steps.length; sIdx++) {
      const step = steps[sIdx];
      const tile = getTile(state, step.gx, step.gy);
      const elev =
        !input.dragPreview.isDemolish && dragDef?.isPlatform
          ? tile
            ? tile.elevation
            : 0
          : getEffectiveTileElevation(state, step.gx, step.gy);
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

        // Direction chevron along directional belt/rail path (omit for omnidirectional platforms)
        if (!dragDef?.isPlatform) {
          const dispDir = ((step.dir + camera.rotation) % 4) as Direction;
          const [fx0, fy0] = EDGE_MID_VEC[dispDir];
          const ax = pos.sx + fx0 * z * 0.45;
          const ay = pos.sy + fy0 * z * 0.45;
          ctx.strokeStyle = step.valid ? '#86B88A' : '#C46F65';
          ctx.lineWidth = Math.max(1.4, 2 * z);
          ctx.beginPath();
          const prevStep = sIdx > 0 ? steps[sIdx - 1] : null;
          const isDragCorner =
            prevStep !== null &&
            Math.abs(step.gx - prevStep.gx) + Math.abs(step.gy - prevStep.gy) === 1 &&
            prevStep.dir !== step.dir &&
            (prevStep.dir + 2) % 4 !== step.dir;
          if (
            input.activeBuildDefId === 'conveyor_belt_ltr' ||
            input.activeBuildDefId === 'conveyor_belt_rtl'
          ) {
            const inDir =
              input.activeBuildDefId === 'conveyor_belt_ltr'
                ? (((dispDir + 3) % 4) as Direction)
                : (((dispDir + 1) % 4) as Direction);
            const [ix0, iy0] = EDGE_MID_VEC[inDir];
            ctx.moveTo(pos.sx + ix0 * z * 0.45, pos.sy + iy0 * z * 0.45);
            ctx.quadraticCurveTo(pos.sx, pos.sy, ax, ay);
          } else if (isDragCorner && prevStep) {
            const inDir = ((prevStep.dir + 2 + camera.rotation) % 4) as Direction;
            const [ix0, iy0] = EDGE_MID_VEC[inDir];
            ctx.moveTo(pos.sx + ix0 * z * 0.45, pos.sy + iy0 * z * 0.45);
            ctx.quadraticCurveTo(pos.sx, pos.sy, ax, ay);
          } else {
            ctx.moveTo(pos.sx, pos.sy);
            ctx.lineTo(ax, ay);
          }
          ctx.stroke();
        }
      }
    }
  }

  // Pass 4.9: Floating Revenue Texts (+$X)
  if (input.showFloatingTexts !== false && state.floatingTexts && state.floatingTexts.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of state.floatingTexts) {
      const progress = Math.max(0, Math.min(1, ft.ageSec / Math.max(0.1, ft.durationSec)));
      const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      const base = gridToScreen(
        ft.gx,
        ft.gy,
        getEffectiveTileElevation(state, Math.round(ft.gx), Math.round(ft.gy)),
        camera,
        state,
        viewW,
        viewH
      );
      const fy = base.sy - 22 * z - progress * 28 * z;
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.max(11, Math.round(13 * z))}px "IBM Plex Mono", monospace`;
      ctx.strokeStyle = '#101419';
      ctx.lineWidth = Math.max(2.5, 3 * z);
      ctx.strokeText(ft.text, base.sx, fy);
      ctx.fillStyle = ft.color || '#86B88A';
      ctx.fillText(ft.text, base.sx, fy);
    }
    ctx.restore();
  }
}
