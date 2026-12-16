import { BUILDINGS } from '../data/buildings';
import { BuildingInstance, Direction } from '../types/game';
import { createDesignContext } from './designPrimitives';
import { drawEra8Machine } from './designsEra8';
import { drawProcessingOrManufacturing } from './designsProcessing';
import { drawCivicUtilityPower, drawStorageRetailHousing } from './designsStorageCivic';
import { getRotatedFootprint } from './placement';
import { getRenderEffectsConfig } from './stateCache';

export const TILE_W = 64;
export const TILE_H = 32;

export type WallTexture = 'none' | 'brick' | 'wood' | 'stone' | 'metal' | 'glass';

const shadeHexCache = new Map<string, Map<number, string>>();

export function shadeHex(hex: string, pct: number): string {
  let byPct = shadeHexCache.get(hex);
  if (byPct) {
    const cached = byPct.get(pct);
    if (cached !== undefined) return cached;
  } else {
    if (shadeHexCache.size > 512) {
      shadeHexCache.clear();
    }
    byPct = new Map<number, string>();
    shadeHexCache.set(hex, byPct);
  }
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + pct));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + pct));
  const b = Math.max(0, Math.min(255, (num & 255) + pct));
  const result = `rgb(${r},${g},${b})`;
  byPct.set(pct, result);
  return result;
}

interface IsoBoxOpts {
  cx: number;
  cy: number;
  wTiles: number;
  hTiles: number;
  heightPx: number;
  z: number;
  topCol: string;
  leftCol: string;
  rightCol: string;
  texture?: WallTexture;
  outline?: string;
  noShadow?: boolean;
}

function drawWallTexture(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pxH: number,
  z: number,
  tex: WallTexture,
  isRight: boolean
): void {
  const fx = getRenderEffectsConfig();
  if (tex === 'none' || z < 0.55 || !fx.showBuildingDetails || fx.quality === 'performance' || fx.quality === 'ultra_low') return;

  const dx = x1 - x0;
  const dy = y1 - y0;

  if (tex === 'brick' || tex === 'stone') {
    const rows = Math.max(2, Math.round(pxH / (4.5 * z)));
    ctx.strokeStyle = tex === 'stone' ? 'rgba(255,255,255,0.14)' : 'rgba(20,16,14,0.28)';
    ctx.lineWidth = Math.max(0.7, 0.9 * z);
    ctx.beginPath();
    for (let r = 1; r < rows; r++) {
      const f = r / rows;
      ctx.moveTo(x0, y0 + f * pxH);
      ctx.lineTo(x1, y1 + f * pxH);

      const cols = tex === 'stone' ? 3 : 4;
      const offset = r % 2 === 0 ? 0.5 : 0;
      const yTopOff = ((r - 1) / rows) * pxH;
      const yBotOff = f * pxH;
      for (let c = 0; c < cols; c++) {
        const u = (c + offset) / cols;
        if (u <= 0.05 || u >= 0.95) continue;
        const bx = x0 + dx * u;
        const by = y0 + dy * u;
        ctx.moveTo(bx, by + yTopOff);
        ctx.lineTo(bx, by + yBotOff);
      }
    }
    ctx.stroke();
  } else if (tex === 'wood') {
    const planks = Math.max(2, Math.round(pxH / (4 * z)));
    ctx.strokeStyle = 'rgba(28, 18, 10, 0.34)';
    ctx.lineWidth = Math.max(0.7, 0.9 * z);
    ctx.beginPath();
    for (let r = 1; r < planks; r++) {
      const f = r / planks;
      ctx.moveTo(x0, y0 + f * pxH);
      ctx.lineTo(x1, y1 + f * pxH);
    }
    ctx.stroke();

    // Corner timber framing
    ctx.strokeStyle = 'rgba(42, 26, 14, 0.45)';
    ctx.lineWidth = Math.max(1, 1.8 * z);
    ctx.beginPath();
    ctx.moveTo(x0 + dx * 0.06, y0 + dy * 0.06);
    ctx.lineTo(x0 + dx * 0.06, y0 + dy * 0.06 + pxH);
    ctx.moveTo(x1 - dx * 0.06, y1 - dy * 0.06);
    ctx.lineTo(x1 - dx * 0.06, y1 - dy * 0.06 + pxH);
    ctx.stroke();
  } else if (tex === 'metal') {
    if (pxH <= 3.2 * z) return;
    const ribs = 5;
    ctx.strokeStyle = isRight ? 'rgba(0,0,0,0.24)' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    for (let c = 1; c < ribs; c++) {
      const u = c / ribs;
      const rx = x0 + dx * u;
      const ry = y0 + dy * u;
      ctx.moveTo(rx, ry + 1.5 * z);
      ctx.lineTo(rx, ry + pxH - 1.5 * z);
    }
    ctx.stroke();
  } else if (tex === 'glass') {
    // Glass mullions & horizontal reflection line
    ctx.strokeStyle = 'rgba(220, 245, 255, 0.35)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    for (let c = 1; c <= 3; c++) {
      const u = c / 4;
      ctx.moveTo(x0 + dx * u, y0 + dy * u);
      ctx.lineTo(x0 + dx * u, y0 + dy * u + pxH);
    }
    ctx.moveTo(x0, y0 + pxH * 0.5);
    ctx.lineTo(x1, y1 + pxH * 0.5);
    ctx.stroke();
  }
}

export function drawIsoBoxTextured(ctx: CanvasRenderingContext2D, opts: IsoBoxOpts): {
  topPt: { x: number; y: number };
  rightPt: { x: number; y: number };
  botPt: { x: number; y: number };
  leftPt: { x: number; y: number };
  roofCenter: { x: number; y: number };
} {
  const { cx, cy, wTiles, hTiles, heightPx, z, topCol, leftCol, rightCol, texture = 'none', outline, noShadow } = opts;
  const hw = (TILE_W / 2) * z * 0.86;
  const hh = (TILE_H / 2) * z * 0.86;
  const pxH = heightPx * z;

  const topPt = {
    x: cx - hw * (wTiles - hTiles) * 0.5,
    y: cy - hh * (wTiles + hTiles) * 0.5 - pxH,
  };
  const rightPt = {
    x: cx + hw * (wTiles + hTiles) * 0.5,
    y: cy + hh * (wTiles - hTiles) * 0.5 - pxH,
  };
  const botPt = {
    x: cx + hw * (wTiles - hTiles) * 0.5,
    y: cy + hh * (wTiles + hTiles) * 0.5 - pxH,
  };
  const leftPt = {
    x: cx - hw * (wTiles + hTiles) * 0.5,
    y: cy - hh * (wTiles - hTiles) * 0.5 - pxH,
  };

  if (!noShadow && getRenderEffectsConfig().showShadows) {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.28)';
    ctx.beginPath();
    ctx.moveTo(leftPt.x + 3 * z, leftPt.y + pxH + 2 * z);
    ctx.lineTo(botPt.x + 6 * z, botPt.y + pxH + 4 * z);
    ctx.lineTo(rightPt.x + 8 * z, rightPt.y + pxH + 2 * z);
    ctx.lineTo(topPt.x + 3 * z, topPt.y + pxH);
    ctx.closePath();
    ctx.fill();
  }

  // Left wall
  ctx.fillStyle = leftCol;
  ctx.beginPath();
  ctx.moveTo(leftPt.x, leftPt.y);
  ctx.lineTo(botPt.x, botPt.y);
  ctx.lineTo(botPt.x, botPt.y + pxH);
  ctx.lineTo(leftPt.x, leftPt.y + pxH);
  ctx.closePath();
  ctx.fill();
  drawWallTexture(ctx, leftPt.x, leftPt.y, botPt.x, botPt.y, pxH, z, texture, false);

  // Right wall
  ctx.fillStyle = rightCol;
  ctx.beginPath();
  ctx.moveTo(botPt.x, botPt.y);
  ctx.lineTo(rightPt.x, rightPt.y);
  ctx.lineTo(rightPt.x, rightPt.y + pxH);
  ctx.lineTo(botPt.x, botPt.y + pxH);
  ctx.closePath();
  ctx.fill();
  drawWallTexture(ctx, botPt.x, botPt.y, rightPt.x, rightPt.y, pxH, z, texture, true);

  // Top face
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.moveTo(topPt.x, topPt.y);
  ctx.lineTo(rightPt.x, rightPt.y);
  ctx.lineTo(botPt.x, botPt.y);
  ctx.lineTo(leftPt.x, leftPt.y);
  ctx.closePath();
  ctx.fill();

  // Subtle edge outline for crisp silhouette
  ctx.strokeStyle = outline || 'rgba(18, 22, 28, 0.45)';
  ctx.lineWidth = outline ? Math.max(1.8, 2.2 * z) : Math.max(0.7, 0.9 * z);
  ctx.beginPath();
  ctx.moveTo(topPt.x, topPt.y);
  ctx.lineTo(rightPt.x, rightPt.y);
  ctx.lineTo(rightPt.x, rightPt.y + pxH);
  ctx.lineTo(botPt.x, botPt.y + pxH);
  ctx.lineTo(leftPt.x, leftPt.y + pxH);
  ctx.lineTo(leftPt.x, leftPt.y);
  ctx.closePath();
  ctx.stroke();

  return {
    topPt,
    rightPt,
    botPt,
    leftPt,
    roofCenter: {
      x: (topPt.x + botPt.x) * 0.5,
      y: (topPt.y + botPt.y) * 0.5,
    },
  };
}

function drawGableRoof(
  ctx: CanvasRenderingContext2D,
  pts: ReturnType<typeof drawIsoBoxTextured>,
  peakPx: number,
  z: number,
  roofColor: string,
  gableColor: string,
  alongW = true,
  shingles = true
): void {
  const peak = peakPx * z;
  const { topPt, rightPt, botPt, leftPt } = pts;

  const ridgeA = alongW
    ? { x: (topPt.x + leftPt.x) * 0.5, y: (topPt.y + leftPt.y) * 0.5 - peak }
    : { x: (topPt.x + rightPt.x) * 0.5, y: (topPt.y + rightPt.y) * 0.5 - peak };
  const ridgeB = alongW
    ? { x: (rightPt.x + botPt.x) * 0.5, y: (rightPt.y + botPt.y) * 0.5 - peak }
    : { x: (leftPt.x + botPt.x) * 0.5, y: (leftPt.y + botPt.y) * 0.5 - peak };

  if (alongW) {
    // Back slope
    ctx.fillStyle = shadeHex(roofColor, -14);
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(rightPt.x, rightPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.lineTo(ridgeA.x, ridgeA.y);
    ctx.closePath();
    ctx.fill();

    // Front-left slope
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(leftPt.x, leftPt.y);
    ctx.lineTo(botPt.x, botPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.lineTo(ridgeA.x, ridgeA.y);
    ctx.closePath();
    ctx.fill();

    // Front-right gable triangle
    ctx.fillStyle = gableColor;
    ctx.beginPath();
    ctx.moveTo(botPt.x, botPt.y);
    ctx.lineTo(rightPt.x, rightPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.closePath();
    ctx.fill();
  } else {
    // Back slope
    ctx.fillStyle = shadeHex(roofColor, -14);
    ctx.beginPath();
    ctx.moveTo(topPt.x, topPt.y);
    ctx.lineTo(leftPt.x, leftPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.lineTo(ridgeA.x, ridgeA.y);
    ctx.closePath();
    ctx.fill();

    // Front-right slope
    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(rightPt.x, rightPt.y);
    ctx.lineTo(botPt.x, botPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.lineTo(ridgeA.x, ridgeA.y);
    ctx.closePath();
    ctx.fill();

    // Front-left gable triangle
    ctx.fillStyle = gableColor;
    ctx.beginPath();
    ctx.moveTo(leftPt.x, leftPt.y);
    ctx.lineTo(botPt.x, botPt.y);
    ctx.lineTo(ridgeB.x, ridgeB.y);
    ctx.closePath();
    ctx.fill();
  }

  // Roof ridge & eave lines
  ctx.strokeStyle = 'rgba(20, 22, 26, 0.5)';
  ctx.lineWidth = Math.max(0.8, 1.1 * z);
  ctx.beginPath();
  ctx.moveTo(ridgeA.x, ridgeA.y);
  ctx.lineTo(ridgeB.x, ridgeB.y);
  ctx.stroke();

  const fx = getRenderEffectsConfig();
  if (shingles && fx.showBuildingDetails && fx.quality !== 'performance' && fx.quality !== 'ultra_low' && z >= 0.6) {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = Math.max(0.6, 0.8 * z);
    for (let i = 1; i <= 2; i++) {
      const t = i / 3;
      const sx1 = (alongW ? leftPt.x : rightPt.x) * (1 - t) + ridgeA.x * t;
      const sy1 = (alongW ? leftPt.y : rightPt.y) * (1 - t) + ridgeA.y * t;
      const sx2 = botPt.x * (1 - t) + ridgeB.x * t;
      const sy2 = botPt.y * (1 - t) + ridgeB.y * t;
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }
  }
}

function drawSawtoothRoof(
  ctx: CanvasRenderingContext2D,
  pts: ReturnType<typeof drawIsoBoxTextured>,
  z: number,
  roofCol: string
): void {
  const { topPt, rightPt, botPt, leftPt } = pts;
  const teeth = 3;
  for (let i = 0; i < teeth; i++) {
    const f0 = i / teeth;
    const f1 = (i + 1) / teeth;
    const lx0 = leftPt.x + (botPt.x - leftPt.x) * f0;
    const ly0 = leftPt.y + (botPt.y - leftPt.y) * f0;
    const lx1 = leftPt.x + (botPt.x - leftPt.x) * f1;
    const ly1 = leftPt.y + (botPt.y - leftPt.y) * f1;

    const rx0 = topPt.x + (rightPt.x - topPt.x) * f0;
    const ry0 = topPt.y + (rightPt.y - topPt.y) * f0;
    const rx1 = topPt.x + (rightPt.x - topPt.x) * f1;
    const ry1 = topPt.y + (rightPt.y - topPt.y) * f1;

    const peak = 6 * z;
    // Sloped dark roof
    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(lx0, ly0);
    ctx.lineTo(rx0, ry0);
    ctx.lineTo(rx1, ry1 - peak);
    ctx.lineTo(lx1, ly1 - peak);
    ctx.closePath();
    ctx.fill();

    // Skylight glass face
    ctx.fillStyle = '#9BC8DE';
    ctx.beginPath();
    ctx.moveTo(lx1, ly1 - peak);
    ctx.lineTo(rx1, ry1 - peak);
    ctx.lineTo(rx1, ry1);
    ctx.lineTo(lx1, ly1);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawIsoCylinder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rxPx: number,
  ryPx: number,
  heightPx: number,
  z: number,
  bodyCol: string,
  topCol: string,
  conePeakPx = 0
): void {
  const rx = rxPx * z;
  const ry = ryPx * z;
  const h = heightPx * z;

  const fx = getRenderEffectsConfig();
  // Shadow
  if (fx.showShadows) {
    ctx.fillStyle = 'rgba(10,14,20,0.24)';
    ctx.beginPath();
    ctx.ellipse(cx + 4 * z, cy + 2 * z, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cylinder body gradient for 3D roundness (flat fill at low zoom / perf mode)
  if (z < 0.65 || fx.quality === 'performance' || fx.quality === 'ultra_low') {
    ctx.fillStyle = bodyCol;
  } else {
    const grad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
    grad.addColorStop(0, shadeHex(bodyCol, -18));
    grad.addColorStop(0.35, shadeHex(bodyCol, 14));
    grad.addColorStop(1, shadeHex(bodyCol, -36));
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(cx - rx, cy - h);
  ctx.ellipse(cx, cy - h, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,22,28,0.45)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.stroke();

  if (conePeakPx > 0) {
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeHex(topCol, 12);
    ctx.beginPath();
    ctx.moveTo(cx - rx, cy - h);
    ctx.lineTo(cx, cy - h - conePeakPx * z);
    ctx.lineTo(cx + rx, cy - h);
    ctx.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export function drawChimney(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  z: number,
  running: boolean,
  timeSec: number,
  seed: number,
  col = '#4A3933'
): void {
  ctx.fillStyle = col;
  ctx.fillRect(x, y - h * z, w * z, h * z);
  ctx.fillStyle = shadeHex(col, -18);
  ctx.fillRect(x + w * 0.55 * z, y - h * z, w * 0.45 * z, h * z);
  ctx.fillStyle = '#2B2F36';
  ctx.fillRect(x - 0.8 * z, y - h * z, (w + 1.6) * z, 2.2 * z);

  if (running && getRenderEffectsConfig().showParticlesAndSmoke) {
    for (let p = 0; p < 2; p++) {
      const puff = (timeSec * 0.9 + seed + p * 0.5) % 1;
      ctx.fillStyle = `rgba(220, 224, 230, ${0.52 * (1 - puff)})`;
      ctx.beginPath();
      ctx.arc(
        x + (w * 0.5 + puff * 8) * z,
        y - (h + 2 + puff * 18) * z,
        (3 + puff * 5) * z,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }
}

function drawWindowRow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  count: number,
  offsetY: number,
  winW: number,
  winH: number,
  z: number,
  lit: boolean
): void {
  ctx.fillStyle = lit ? '#F7D278' : '#324152';
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const wx = x0 + (x1 - x0) * t;
    const wy = y0 + (y1 - y0) * t + offsetY * z;
    ctx.fillRect(wx - (winW * 0.5) * z, wy, winW * z, winH * z);
  }
}

export function drawPad(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  wTiles: number,
  hTiles: number,
  z: number,
  fill: string,
  border: string
): void {
  const hw = (TILE_W / 2) * z * 0.92;
  const hh = (TILE_H / 2) * z * 0.92;
  const top = { x: cx - hw * (wTiles - hTiles) * 0.5, y: cy - hh * (wTiles + hTiles) * 0.5 };
  const right = { x: cx + hw * (wTiles + hTiles) * 0.5, y: cy + hh * (wTiles - hTiles) * 0.5 };
  const bot = { x: cx + hw * (wTiles - hTiles) * 0.5, y: cy + hh * (wTiles + hTiles) * 0.5 };
  const left = { x: cx - hw * (wTiles + hTiles) * 0.5, y: cy - hh * (wTiles - hTiles) * 0.5 };

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bot.x, bot.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(0.8, z);
  ctx.stroke();
}

export interface WaterWheelRenderCoords {
  hx: number;
  hy: number;
  wx: number;
  wy: number;
  wyTop?: number;
  inWater: boolean;
}

export function drawDetailedBuilding(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  isSelected: boolean,
  timeSec: number,
  camRot: Direction,
  waterWheelPos?: WaterWheelRenderCoords,
  stationSignalStatus?: 'green' | 'yellow' | 'red' | 'idle'
): number {
  const def = BUILDINGS[b.defId];
  if (!def) return sy - 20 * z;

  const { w, h } = getRotatedFootprint(def, b.rotation);
  const dispW = camRot === 1 || camRot === 3 ? h : w;
  const dispH = camRot === 1 || camRot === 3 ? w : h;
  const running = b.status === 'running';
  const fx = getRenderEffectsConfig();
  const animRunning = running && fx.showAnimatedMachinery;
  const showParticles = running && fx.showParticlesAndSmoke;
  const showDetails = fx.showBuildingDetails && fx.quality !== 'performance' && fx.quality !== 'ultra_low';
  const outline = isSelected ? '#F5C969' : undefined;

  // Construction scaffolding state
  if (b.constructionProgress < 1) {
    const cx = b.defId === 'water_wheel' && waterWheelPos ? waterWheelPos.hx : sx;
    const cy = b.defId === 'water_wheel' && waterWheelPos ? waterWheelPos.hy : sy;
    const padW = b.defId === 'water_wheel' ? 1 : dispW;
    const padH = b.defId === 'water_wheel' ? 1 : dispH;
    drawPad(ctx, cx, cy, padW, padH, z, '#5E5346', '#8A7860');
    const progH = 18 * Math.max(0.25, b.constructionProgress);
    const box = drawIsoBoxTextured(ctx, {
      cx,
      cy,
      wTiles: padW * 0.85,
      hTiles: padH * 0.85,
      heightPx: progH,
      z,
      topCol: '#9C835D',
      leftCol: '#786244',
      rightCol: '#5E4C35',
      texture: 'wood',
      outline: outline || '#D49B38',
    });
    ctx.fillStyle = '#161B22';
    ctx.fillRect(sx - 16 * z, box.topPt.y - 10 * z, 32 * z, 5 * z);
    ctx.fillStyle = '#D49B38';
    ctx.fillRect(sx - 15 * z, box.topPt.y - 9 * z, 30 * z * b.constructionProgress, 3 * z);
    return box.topPt.y - 12 * z;
  }

  const designCtx = createDesignContext(
    ctx,
    sx,
    sy,
    z,
    b,
    def,
    dispW,
    dispH,
    camRot,
    running,
    timeSec,
    outline,
    stationSignalStatus
  );
  const modularTopY =
    drawProcessingOrManufacturing(designCtx) ??
    drawStorageRetailHousing(designCtx) ??
    drawCivicUtilityPower(designCtx) ??
    drawEra8Machine(designCtx);
  if (modularTopY !== null) {
    return modularTopY;
  }

  const { drawLocalGable, drawLocalPipe, drawLocalCrate } = designCtx;
  const dispDir = ((b.rotation + camRot) % 4) as Direction;
  const isoHw = (TILE_W / 2) * z * 0.86;
  const isoHh = (TILE_H / 2) * z * 0.86;
  const rotUV = (lu: number, lv: number): [number, number] => {
    if (dispDir === 0) return [lu, lv];
    if (dispDir === 1) return [-lv, lu];
    if (dispDir === 2) return [-lu, -lv];
    return [lv, -lu];
  };
  const isoPt = (lu: number, lv: number, elevPx = 0) => {
    const [u, v] = rotUV(lu, lv);
    return {
      x: sx + (u - v) * isoHw,
      y: sy + (u + v) * isoHh - elevPx * z,
      depth: u + v,
    };
  };
  const drawLocalPoly = (
    pts: Array<{ x: number; y: number }>,
    fill: string,
    stroke?: string,
    lineW = 0.9
  ) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(0.7, lineW * z);
      ctx.stroke();
    }
  };
  const drawLocalBox = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    heightPx: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
    texture: WallTexture = 'none',
    boxOutline?: string
  ) => {
    const b00 = isoPt(u0, v0, baseElev);
    const b10 = isoPt(u1, v0, baseElev);
    const b11 = isoPt(u1, v1, baseElev);
    const b01 = isoPt(u0, v1, baseElev);
    const t00 = isoPt(u0, v0, baseElev + heightPx);
    const t10 = isoPt(u1, v0, baseElev + heightPx);
    const t11 = isoPt(u1, v1, baseElev + heightPx);
    const t01 = isoPt(u0, v1, baseElev + heightPx);
    const centerX = (b00.x + b10.x + b11.x + b01.x) * 0.25;

    const corners = [
      { b: b00, t: t00, idx: 0 },
      { b: b10, t: t10, idx: 1 },
      { b: b11, t: t11, idx: 2 },
      { b: b01, t: t01, idx: 3 },
    ];
    let frontIdx = 0;
    for (let i = 1; i < 4; i++) {
      if (corners[i].b.depth > corners[frontIdx].b.depth) frontIdx = i;
    }
    const prevIdx = (frontIdx + 3) % 4;
    const nextIdx = (frontIdx + 1) % 4;
    const backIdx = (frontIdx + 2) % 4;

    const frontC = corners[frontIdx];
    const sideA = corners[prevIdx];
    const sideB = corners[nextIdx];
    const backC = corners[backIdx];

    const pxH = heightPx * z;
    const drawSide = (cA: typeof frontC, cB: typeof frontC) => {
      const midX = (cA.b.x + cB.b.x) * 0.5;
      const isRight = midX >= centerX;
      const pStart = cA.b.x <= cB.b.x ? cA : cB;
      const pEnd = cA.b.x <= cB.b.x ? cB : cA;
      ctx.fillStyle = isRight ? rightCol : leftCol;
      ctx.beginPath();
      ctx.moveTo(pStart.t.x, pStart.t.y);
      ctx.lineTo(pEnd.t.x, pEnd.t.y);
      ctx.lineTo(pEnd.b.x, pEnd.b.y);
      ctx.lineTo(pStart.b.x, pStart.b.y);
      ctx.closePath();
      ctx.fill();
      drawWallTexture(ctx, pStart.t.x, pStart.t.y, pEnd.t.x, pEnd.t.y, pxH, z, texture, isRight);
    };

    drawSide(sideA, frontC);
    drawSide(frontC, sideB);

    // Top face
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(t00.x, t00.y);
    ctx.lineTo(t10.x, t10.y);
    ctx.lineTo(t11.x, t11.y);
    ctx.lineTo(t01.x, t01.y);
    ctx.closePath();
    ctx.fill();

    // Crisp silhouette outline
    ctx.strokeStyle = boxOutline || 'rgba(18, 22, 28, 0.45)';
    ctx.lineWidth = boxOutline ? Math.max(1.7, 2.1 * z) : Math.max(0.7, 0.9 * z);
    ctx.beginPath();
    ctx.moveTo(backC.t.x, backC.t.y);
    ctx.lineTo(sideA.t.x, sideA.t.y);
    ctx.lineTo(sideA.b.x, sideA.b.y);
    ctx.lineTo(frontC.b.x, frontC.b.y);
    ctx.lineTo(sideB.b.x, sideB.b.y);
    ctx.lineTo(sideB.t.x, sideB.t.y);
    ctx.closePath();
    ctx.stroke();

    return { t00, t10, t11, t01, topY: Math.min(t00.y, t10.y, t11.y, t01.y) };
  };

  let topLabelY = sy - 28 * z;

  switch (b.defId) {
    // --- EXTRACTION ---
    case 'lumberjack_hut': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5B503E', '#786850');
      const box = drawIsoBoxTextured(ctx, {
        cx: sx - 2 * z,
        cy: sy,
        wTiles: 0.64,
        hTiles: 0.64,
        heightPx: 12,
        z,
        topCol: '#9C683E',
        leftCol: '#7D5130',
        rightCol: '#5E3C23',
        texture: 'wood',
        outline,
      });
      drawGableRoof(ctx, box, 8, z, '#A66E44', '#7D5130', true);
      drawChimney(ctx, box.roofCenter.x + 3 * z, box.roofCenter.y - 3 * z, 3, 8, z, running, timeSec, b.x);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#8F5D38';
        ctx.fillRect(sx + (3 + i * 1.8) * z, sy + (2 - i * 1.3) * z, 7.5 * z, 2.2 * z);
      }
      topLabelY = box.topPt.y - 10 * z;
      break;
    }

    case 'woodcutter': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#514736', '#74644B');
      // Main timber logging lodge on back-left
      const lodge = drawLocalBox(-0.84, -0.82, 0.22, 0.28, 0, 14, '#9A663D', '#764B2C', '#56361E', 'wood', outline);
      // Gable roof over lodge
      const rPeakA = isoPt(-0.84, -0.27, 23);
      const rPeakB = isoPt(0.22, -0.27, 23);
      drawLocalPoly([lodge.t00, lodge.t10, rPeakB, rPeakA], '#9E683E', 'rgba(20,22,26,0.45)', 0.9);
      drawLocalPoly([lodge.t01, lodge.t11, rPeakB, rPeakA], '#AE7547', 'rgba(20,22,26,0.45)', 0.9);
      drawLocalPoly([lodge.t10, lodge.t11, rPeakB], '#764B2C', 'rgba(20,22,26,0.45)', 0.8);
      const chimPt = isoPt(-0.48, -0.5, 20);
      drawChimney(ctx, chimPt.x, chimPt.y, 3.5, 10, z, running, timeSec, b.x);

      // Covered sawbuck shed extension & animated crosscut saw
      drawLocalBox(0.24, -0.78, 0.84, 0.08, 0, 10, '#855A37', '#664327', '#4B301B', 'wood', outline);
      const sawSlide = animRunning ? Math.sin(timeSec * 5.2) * 0.14 : 0;
      const sawA = isoPt(0.42 + sawSlide, 0.42, 6);
      const sawB = isoPt(0.72 + sawSlide, 0.42, 6);
      ctx.strokeStyle = '#B8C4CE';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(sawA.x, sawA.y);
      ctx.lineTo(sawB.x, sawB.y);
      ctx.stroke();

      // Stacked timber log racks in front yard
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3 - row; col++) {
          const p0 = isoPt(-0.62 + col * 0.24 + row * 0.12, 0.48, 2 + row * 3.2);
          const p1 = isoPt(-0.62 + col * 0.24 + row * 0.12, 0.88, 2 + row * 3.2);
          ctx.strokeStyle = '#7C4E2E';
          ctx.lineWidth = Math.max(2.2, 3.4 * z);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          ctx.fillStyle = '#C9A272';
          ctx.beginPath();
          ctx.arc(p1.x, p1.y, 1.5 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.lineCap = 'butt';
      topLabelY = Math.min(rPeakA.y, rPeakB.y) - 10 * z;
      break;
    }

    case 'stone_quarry': {
      // Open-pit terraced limestone quarry + crusher house + slewing derrick crane
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5C6168', '#838A94');

      // Recessed 3-step terraced stone pit on front-right quadrant
      const pitTiers: Array<{ u0: number; v0: number; u1: number; v1: number; top: string; wallL: string; wallR: string; depth: number }> = [
        { u0: -0.05, v0: -0.08, u1: 0.92, v1: 0.9, top: '#4E535A', wallL: '#6A7078', wallR: '#42474E', depth: -3 },
        { u0: 0.14, v0: 0.1, u1: 0.78, v1: 0.74, top: '#3B4046', wallL: '#565C63', wallR: '#32363C', depth: -6 },
        { u0: 0.3, v0: 0.26, u1: 0.64, v1: 0.6, top: '#2A2E34', wallL: '#3E434A', wallR: '#23272C', depth: -9 },
      ];
      for (const tier of pitTiers) {
        const rim00 = isoPt(tier.u0, tier.v0, 0);
        const rim10 = isoPt(tier.u1, tier.v0, 0);
        const rim11 = isoPt(tier.u1, tier.v1, 0);
        const rim01 = isoPt(tier.u0, tier.v1, 0);
        const bot00 = isoPt(tier.u0, tier.v0, tier.depth);
        const bot10 = isoPt(tier.u1, tier.v0, tier.depth);
        const bot11 = isoPt(tier.u1, tier.v1, tier.depth);
        const bot01 = isoPt(tier.u0, tier.v1, tier.depth);
        drawLocalPoly([bot00, bot10, bot11, bot01], tier.top, 'rgba(18,22,26,0.45)', 0.8);
        // Back inner cut rock walls (facing viewer)
        drawLocalPoly([rim00, rim10, bot10, bot00], tier.wallR, 'rgba(18,22,26,0.4)', 0.7);
        drawLocalPoly([rim00, rim01, bot01, bot00], tier.wallL, 'rgba(18,22,26,0.4)', 0.7);
      }

      // Stone masonry crusher house (back-left)
      const crusher = drawLocalBox(-0.84, -0.82, 0.02, -0.04, 0, 15, '#9BA2AA', '#7A8189', '#5A6068', 'stone', outline);
      // Sloped metal hopper roof
      const hopA = isoPt(-0.8, -0.43, 21);
      const hopB = isoPt(0.0, -0.43, 21);
      drawLocalPoly([crusher.t00, crusher.t10, hopB, hopA], '#6F7780', 'rgba(18,22,28,0.5)', 0.9);
      drawLocalPoly([crusher.t01, crusher.t11, hopB, hopA], '#879099', 'rgba(18,22,28,0.5)', 0.9);
      drawLocalPoly([crusher.t10, crusher.t11, hopB], '#596068', 'rgba(18,22,28,0.5)', 0.8);

      // Cut limestone ashlar blocks stacked in loading yard
      drawLocalBox(-0.76, 0.34, -0.44, 0.66, 0, 5.5, '#C0C6CE', '#9EA5AD', '#7B828A', 'stone');
      drawLocalBox(-0.42, 0.44, -0.14, 0.74, 0, 4.5, '#B6BCC4', '#949BA3', '#727982', 'stone');
      drawLocalBox(-0.72, 0.38, -0.48, 0.62, 5.5, 4.5, '#CAD0D8', '#A8AFB7', '#848B94', 'stone');

      // Pivoting Quarry Derrick Crane
      const mastBase = isoPt(-0.08, 0.14, 0);
      const mastTop = isoPt(-0.08, 0.14, 27);
      const guyA = isoPt(-0.48, -0.02, 13);
      const guyB = isoPt(-0.18, 0.56, 0);
      ctx.strokeStyle = '#73553A';
      ctx.lineWidth = Math.max(1.3, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(guyA.x, guyA.y);
      ctx.lineTo(mastTop.x, mastTop.y);
      ctx.moveTo(guyB.x, guyB.y);
      ctx.lineTo(mastTop.x, mastTop.y);
      ctx.stroke();

      ctx.strokeStyle = '#8F6A47';
      ctx.lineWidth = Math.max(2.0, 2.8 * z);
      ctx.beginPath();
      ctx.moveTo(mastBase.x, mastBase.y);
      ctx.lineTo(mastTop.x, mastTop.y);
      ctx.stroke();

      const slew = animRunning ? Math.sin(timeSec * 1.4) * 0.18 : 0;
      const boomTip = isoPt(0.46 + slew, 0.44 - slew * 0.6, 24);
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(1.8, 2.4 * z);
      ctx.beginPath();
      ctx.moveTo(mastBase.x, mastBase.y - 5 * z);
      ctx.lineTo(boomTip.x, boomTip.y);
      ctx.stroke();
      ctx.strokeStyle = '#3C424A';
      ctx.lineWidth = Math.max(0.9, 1.2 * z);
      ctx.beginPath();
      ctx.moveTo(mastTop.x, mastTop.y);
      ctx.lineTo(boomTip.x, boomTip.y);
      ctx.stroke();

      // Suspended hoisted stone block
      const lift = animRunning ? (Math.sin(timeSec * 2.8) * 2.5 + 2.5) * z : 2 * z;
      const cableEndY = boomTip.y + 9 * z + lift;
      ctx.beginPath();
      ctx.moveTo(boomTip.x, boomTip.y);
      ctx.lineTo(boomTip.x, cableEndY);
      ctx.stroke();
      ctx.fillStyle = '#B5BCC4';
      ctx.strokeStyle = '#2C3138';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.fillRect(boomTip.x - 3 * z, cableEndY, 6 * z, 4.5 * z);
      ctx.strokeRect(boomTip.x - 3 * z, cableEndY, 6 * z, 4.5 * z);

      topLabelY = mastTop.y - 8 * z;
      break;
    }

    case 'iron_mine': {
      // Hillside rock-face mine adit + narrow-gauge ore cart rail + hoist shack
      drawPad(ctx, sx, sy, dispW, dispH, z, '#56453E', '#7D6054');

      // Layered iron-rock hillside bluff at back-left
      drawLocalBox(-0.88, -0.88, 0.42, -0.06, 0, 18, '#7A5D50', '#634A3F', '#4A372F', 'stone', outline);
      drawLocalBox(-0.78, -0.78, 0.24, -0.18, 18, 7, '#8A695B', '#6E5347', '#543E35', 'stone');

      // Dark arched tunnel adit opening facing front-right (towards +v yard)
      const adL = isoPt(-0.42, -0.05, 0);
      const adR = isoPt(-0.02, -0.05, 0);
      const adTR = isoPt(-0.02, -0.05, 11.5);
      const adTL = isoPt(-0.42, -0.05, 11.5);
      const adApex = isoPt(-0.22, -0.05, 14);
      drawLocalPoly([adL, adR, adTR, adApex, adTL], '#141110', '#4A3628', 1.4);

      // Timber pit-prop tunnel frame
      ctx.strokeStyle = '#7D5739';
      ctx.lineWidth = Math.max(2.0, 2.7 * z);
      ctx.beginPath();
      ctx.moveTo(adL.x, adL.y);
      ctx.lineTo(adTL.x, adTL.y);
      ctx.lineTo(adApex.x, adApex.y);
      ctx.lineTo(adTR.x, adTR.y);
      ctx.lineTo(adR.x, adR.y);
      ctx.stroke();

      // Warm mine tunnel lantern inside portal when running
      if (showParticles) {
        const lanternPt = isoPt(-0.22, -0.05, 9.5);
        ctx.fillStyle = '#F5B849';
        ctx.beginPath();
        ctx.arc(lanternPt.x, lanternPt.y, 2.2 * z, 0, Math.PI * 2);
        ctx.fill();
      }

      // Narrow-gauge rail sleepers & steel tracks extending from tunnel to front edge
      for (let i = 0; i < 6; i++) {
        const rv = 0.02 + i * 0.16;
        const sL = isoPt(-0.36, rv, 0.3);
        const sR = isoPt(-0.08, rv, 0.3);
        ctx.strokeStyle = '#5C402B';
        ctx.lineWidth = Math.max(1.2, 1.8 * z);
        ctx.beginPath();
        ctx.moveTo(sL.x, sL.y);
        ctx.lineTo(sR.x, sR.y);
        ctx.stroke();
      }
      for (const railU of [-0.3, -0.14]) {
        const r0 = isoPt(railU, -0.04, 0.6);
        const r1 = isoPt(railU, 0.88, 0.6);
        ctx.strokeStyle = '#9BA7B4';
        ctx.lineWidth = Math.max(1.0, 1.4 * z);
        ctx.beginPath();
        ctx.moveTo(r0.x, r0.y);
        ctx.lineTo(r1.x, r1.y);
        ctx.stroke();
      }

      // Animated iron ore minecart rolling out of the tunnel
      const cartV = animRunning ? 0.16 + (Math.sin(timeSec * 1.9) * 0.5 + 0.5) * 0.52 : 0.42;
      drawLocalBox(-0.34, cartV, -0.1, cartV + 0.22, 1, 5, '#C76F4B', '#5A6169', '#3F454C', 'metal');
      const orePeak = isoPt(-0.22, cartV + 0.11, 8.2);
      const oreA = isoPt(-0.32, cartV + 0.02, 6);
      const oreB = isoPt(-0.12, cartV + 0.02, 6);
      const oreC = isoPt(-0.12, cartV + 0.2, 6);
      const oreD = isoPt(-0.32, cartV + 0.2, 6);
      drawLocalPoly([oreA, oreB, orePeak], '#D47B52');
      drawLocalPoly([oreB, oreC, orePeak], '#B05C38');
      drawLocalPoly([oreC, oreD, orePeak], '#C97049');
      drawLocalPoly([oreD, oreA, orePeak], '#DF8A62');

      // Side hoist shed + timber headframe pulley + hematite ore mound
      const hoist = drawLocalBox(0.28, 0.14, 0.84, 0.72, 0, 11, '#7D6054', '#5B4D47', '#423732', 'wood', outline);
      const hpA = isoPt(0.56, 0.14, 16.5);
      const hpB = isoPt(0.56, 0.72, 16.5);
      drawLocalPoly([hoist.t00, hoist.t01, hpB, hpA], '#7D6054', 'rgba(18,22,26,0.45)', 0.8);
      drawLocalPoly([hoist.t10, hoist.t11, hpB, hpA], '#634A3F', 'rgba(18,22,26,0.45)', 0.8);
      drawLocalPoly([hoist.t01, hoist.t11, hpB], '#523C33');

      const hfBaseL = isoPt(0.42, -0.25, 18);
      const hfBaseR = isoPt(0.76, -0.25, 18);
      const hfTop = isoPt(0.59, -0.25, 31);
      ctx.strokeStyle = '#7C583B';
      ctx.lineWidth = Math.max(1.5, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(hfBaseL.x, hfBaseL.y);
      ctx.lineTo(hfTop.x, hfTop.y);
      ctx.lineTo(hfBaseR.x, hfBaseR.y);
      ctx.stroke();
      ctx.save();
      ctx.translate(hfTop.x, hfTop.y + 2.5 * z);
      ctx.rotate(animRunning ? timeSec * 4 : 0);
      ctx.strokeStyle = '#D49B38';
      ctx.lineWidth = Math.max(1.1, 1.4 * z);
      ctx.beginPath();
      ctx.arc(0, 0, 3.6 * z, 0, Math.PI * 2);
      ctx.moveTo(-3.6 * z, 0);
      ctx.lineTo(3.6 * z, 0);
      ctx.stroke();
      ctx.restore();

      // Iron ore mound on front-right apron
      const mPt = isoPt(0.54, 0.84, 0);
      ctx.fillStyle = '#B85D3B';
      ctx.beginPath();
      ctx.ellipse(mPt.x, mPt.y, 6.5 * z, 3.8 * z, 0, Math.PI, 0);
      ctx.fill();

      topLabelY = hfTop.y - 6 * z;
      break;
    }

    case 'coal_mine': {
      // Brick colliery winding house + steel lattice pithead + enclosed tipple & anthracite piles
      drawPad(ctx, sx, sy, dispW, dispH, z, '#292D34', '#4B525D');

      // Dark brick boiler & engine house (back-left)
      const boiler = drawLocalBox(-0.84, -0.82, -0.06, -0.06, 0, 16, '#484E57', '#5E423D', '#432F2B', 'brick', outline);
      const bPeakA = isoPt(-0.84, -0.44, 22);
      const bPeakB = isoPt(-0.06, -0.44, 22);
      drawLocalPoly([boiler.t00, boiler.t10, bPeakB, bPeakA], '#3C424B', 'rgba(15,18,22,0.5)', 0.8);
      drawLocalPoly([boiler.t01, boiler.t11, bPeakB, bPeakA], '#515863', 'rgba(15,18,22,0.5)', 0.8);
      drawLocalPoly([boiler.t10, boiler.t11, bPeakB], '#432F2B');
      const chimPt = isoPt(-0.62, -0.64, 18);
      drawChimney(ctx, chimPt.x, chimPt.y, 4.2, 16, z, running, timeSec, b.x + 1.3, '#3B2C29');

      // Vertical shaft collar + Steel Lattice Winding Tower (back-right)
      drawLocalBox(0.06, -0.72, 0.78, -0.02, 0, 3.5, '#1A1D22', '#3A4049', '#2A2F36', 'metal');
      const leg00 = isoPt(0.14, -0.64, 3);
      const leg10 = isoPt(0.7, -0.64, 3);
      const leg11 = isoPt(0.7, -0.1, 3);
      const leg01 = isoPt(0.14, -0.1, 3);
      const cap0 = isoPt(0.32, -0.46, 33);
      const cap1 = isoPt(0.52, -0.28, 33);
      ctx.strokeStyle = '#6B7685';
      ctx.lineWidth = Math.max(1.5, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(leg00.x, leg00.y);
      ctx.lineTo(cap0.x, cap0.y);
      ctx.moveTo(leg10.x, leg10.y);
      ctx.lineTo(cap0.x, cap0.y);
      ctx.moveTo(leg01.x, leg01.y);
      ctx.lineTo(cap1.x, cap1.y);
      ctx.moveTo(leg11.x, leg11.y);
      ctx.lineTo(cap1.x, cap1.y);
      ctx.moveTo(cap0.x, cap0.y);
      ctx.lineTo(cap1.x, cap1.y);
      ctx.stroke();

      // Dual counter-rotating sheave wheels on pithead crown
      for (const [idx, wp] of [cap0, cap1].entries()) {
        ctx.save();
        ctx.translate(wp.x, wp.y);
        ctx.rotate(animRunning ? timeSec * (idx === 0 ? 4.5 : -4.5) : 0);
        ctx.strokeStyle = '#D49B38';
        ctx.lineWidth = Math.max(1.2, 1.5 * z);
        ctx.beginPath();
        ctx.arc(0, 0, 4.2 * z, 0, Math.PI * 2);
        ctx.moveTo(-4.2 * z, 0);
        ctx.lineTo(4.2 * z, 0);
        ctx.moveTo(0, -4.2 * z);
        ctx.lineTo(0, 4.2 * z);
        ctx.stroke();
        ctx.restore();
      }

      // Inclined covered tipple chute running from winding tower down to coal bunker
      const chTopA = isoPt(0.26, -0.14, 18);
      const chTopB = isoPt(0.56, -0.14, 18);
      const chBotA = isoPt(0.22, 0.56, 11);
      const chBotB = isoPt(0.54, 0.56, 11);
      drawLocalPoly([chTopA, chTopB, chBotB, chBotA], '#4B535E', '#1E2228', 0.9);
      const chBotALow = isoPt(0.22, 0.56, 7);
      const chBotBLow = isoPt(0.54, 0.56, 7);
      const chTopALow = isoPt(0.26, -0.14, 14);
      drawLocalPoly([chTopA, chBotA, chBotALow, chTopALow], '#363C44', '#1E2228', 0.8);
      drawLocalPoly([chBotA, chBotB, chBotBLow, chBotALow], '#2C3138', '#1E2228', 0.8);

      // Riveted steel coal bunker on front-right
      drawLocalBox(0.14, 0.36, 0.72, 0.84, 0, 9.5, '#1D2126', '#464E58', '#30363E', 'metal', outline);

      // Faceted black anthracite coal heap on front-left
      const cA = isoPt(-0.76, 0.56, 0);
      const cB = isoPt(-0.18, 0.42, 0);
      const cC = isoPt(-0.14, 0.86, 0);
      const cD = isoPt(-0.68, 0.88, 0);
      const cPk = isoPt(-0.44, 0.68, 9.5);
      drawLocalPoly([cA, cB, cPk], '#262B33', '#12151A', 0.7);
      drawLocalPoly([cB, cC, cPk], '#171A20', '#12151A', 0.7);
      drawLocalPoly([cC, cD, cPk], '#1E232A', '#12151A', 0.7);
      drawLocalPoly([cD, cA, cPk], '#2F3640', '#12151A', 0.7);

      topLabelY = Math.min(cap0.y, cap1.y, chimPt.y - 18 * z) - 6 * z;
      break;
    }

    case 'copper_mine': {
      // 2x2 Rustic Copper Mine: earthy rock berm, tall timber & steel headframe with sheave pulley,
      // timber portal with corrugated slate roof, side lean-to awning, wooden crate, and steel minecart loaded with copper ore
      drawPad(ctx, sx, sy, dispW, dispH, z, '#594635', '#3B2D21');

      // Faceted rock & earth spoil mound behind back-right side
      const rockPts = [
        isoPt(0.02, -0.84, 0),
        isoPt(0.84, -0.84, 0),
        isoPt(0.84, 0.08, 0),
        isoPt(0.55, -0.18, 12),
        isoPt(0.24, -0.52, 13),
      ];
      drawLocalPoly([rockPts[0], rockPts[1], rockPts[4]], '#5E4936', 'rgba(20,16,12,0.5)', 0.9);
      drawLocalPoly([rockPts[1], rockPts[2], rockPts[3], rockPts[4]], '#4A392A', 'rgba(20,16,12,0.5)', 0.9);
      drawLocalPoly([rockPts[0], rockPts[4], rockPts[3], isoPt(-0.1, -0.3, 4)], '#6B5440', 'rgba(20,16,12,0.45)', 0.8);
      // Exposed grey slate rock outcrop on berm
      drawLocalPoly(
        [isoPt(0.35, -0.78, 1), isoPt(0.76, -0.68, 2), isoPt(0.62, -0.32, 10), isoPt(0.32, -0.48, 8)],
        '#6A6870',
        '#222024',
        0.9
      );

      // Build depth-sorted sub-elements: back headframe vs main portal shed vs side lean-to vs front cart & crate
      const portalParts: Array<{ depth: number; draw: () => number }> = [];

      // 1. Tall battered timber & steel shaft headframe (back-left)
      portalParts.push({
        depth: isoPt(-0.26, -0.26, 0).depth,
        draw: () => {
          const baseCorners = [
            isoPt(-0.56, -0.56, 0),
            isoPt(0.04, -0.56, 0),
            isoPt(0.04, 0.04, 0),
            isoPt(-0.56, 0.04, 0),
          ];
          const midCorners = [
            isoPt(-0.46, -0.46, 19),
            isoPt(-0.06, -0.46, 19),
            isoPt(-0.06, -0.06, 19),
            isoPt(-0.46, -0.06, 19),
          ];
          const topCorners = [
            isoPt(-0.36, -0.36, 38),
            isoPt(-0.16, -0.36, 38),
            isoPt(-0.16, -0.16, 38),
            isoPt(-0.36, -0.16, 38),
          ];

          // Hoist cable going back down from pulley toward back-left anchor
          const cableTop = isoPt(-0.26, -0.26, 41);
          const cableAnchor = isoPt(-0.74, -0.62, 5);
          ctx.strokeStyle = '#333A42';
          ctx.lineWidth = Math.max(1.0, 1.3 * z);
          ctx.beginPath();
          ctx.moveTo(cableTop.x, cableTop.y);
          ctx.lineTo(cableAnchor.x, cableAnchor.y);
          ctx.stroke();

          // Timber posts & X-bracing
          const drawTimber = (a: { x: number; y: number }, c: { x: number; y: number }, col: string, w = 2.0) => {
            ctx.strokeStyle = '#1E140E';
            ctx.lineWidth = Math.max(1.8, (w + 1.1) * z);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(c.x, c.y);
            ctx.stroke();
            ctx.strokeStyle = col;
            ctx.lineWidth = Math.max(1.1, w * z);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(c.x, c.y);
            ctx.stroke();
          };

          // Back braces then front braces sorted by depth
          const legIdx = [0, 1, 2, 3].sort((a, c) => baseCorners[a].depth - baseCorners[c].depth);
          for (const i of legIdx.slice(0, 2)) {
            drawTimber(baseCorners[i], topCorners[i], '#6B4126', 2.1);
          }
          // Cross-bracing faces
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            drawTimber(baseCorners[i], midCorners[j], '#5E3820', 1.3);
            drawTimber(baseCorners[j], midCorners[i], '#5E3820', 1.3);
            drawTimber(midCorners[i], topCorners[j], '#7A4A2B', 1.3);
            drawTimber(midCorners[j], topCorners[i], '#7A4A2B', 1.3);
            drawTimber(midCorners[i], midCorners[j], '#875434', 1.7);
            drawTimber(topCorners[i], topCorners[j], '#875434', 1.7);
          }
          for (const i of legIdx.slice(2)) {
            drawTimber(baseCorners[i], topCorners[i], '#8C5836', 2.3);
          }

          // Steel arched sheave crown & rotating pulley wheel
          drawLocalBox(-0.38, -0.38, -0.14, -0.14, 38, 2.5, '#7A8896', '#586470', '#3E4752', 'metal', outline);
          const wheelPt = isoPt(-0.26, -0.26, 43);
          ctx.fillStyle = '#4B5663';
          ctx.strokeStyle = '#1B2026';
          ctx.lineWidth = Math.max(1.0, 1.3 * z);
          ctx.beginPath();
          ctx.arc(wheelPt.x, wheelPt.y, 4.5 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.save();
          ctx.translate(wheelPt.x, wheelPt.y);
          ctx.rotate(animRunning ? timeSec * 4.2 : 0.35);
          ctx.strokeStyle = '#A6B4C2';
          ctx.lineWidth = Math.max(1.0, 1.4 * z);
          ctx.beginPath();
          ctx.arc(0, 0, 3.2 * z, 0, Math.PI * 2);
          ctx.moveTo(-3.2 * z, 0);
          ctx.lineTo(3.2 * z, 0);
          ctx.moveTo(0, -3.2 * z);
          ctx.lineTo(0, 3.2 * z);
          ctx.stroke();
          ctx.restore();

          return wheelPt.y - 6 * z;
        },
      });

      // 2. Timber Mine Portal House + Corrugated Slate Gable Roof + Dark Tunnel Entrance
      portalParts.push({
        depth: isoPt(-0.18, 0.14, 0).depth,
        draw: () => {
          const shed = drawLocalBox(-0.60, -0.22, 0.24, 0.50, 0, 11.5, '#784A2C', '#8C5836', '#5E3921', 'wood', outline);
          const peakY = drawLocalGable(-0.64, -0.26, 0.28, 0.54, 11.5, 6.5, '#66768A', '#784A2C', true, '#434F5E');

          // Dark recessed tunnel portal on front-right (+u) face & left-facing timber trim if rotated
          const portalCenter = isoPt(0.24, 0.14, 0);
          const shedCenter = isoPt(-0.18, 0.14, 0);
          if (portalCenter.depth >= shedCenter.depth) {
            const p0 = isoPt(0.245, -0.04, 0);
            const p1 = isoPt(0.245, 0.32, 0);
            const p2 = isoPt(0.245, 0.32, 8.8);
            const p3 = isoPt(0.245, -0.04, 8.8);
            drawLocalPoly([p0, p1, p2, p3], '#161414', '#54321D', 1.4);
            // Timber lintel beam above portal
            const l0 = isoPt(0.25, -0.08, 8.5);
            const l1 = isoPt(0.25, 0.36, 8.5);
            const l2 = isoPt(0.25, 0.36, 10.2);
            const l3 = isoPt(0.25, -0.08, 10.2);
            drawLocalPoly([l0, l1, l2, l3], '#9C6540', '#24160E', 0.9);
          } else {
            const p0 = isoPt(-0.36, 0.505, 0);
            const p1 = isoPt(0.02, 0.505, 0);
            const p2 = isoPt(0.02, 0.505, 8.8);
            const p3 = isoPt(-0.36, 0.505, 8.8);
            drawLocalPoly([p0, p1, p2, p3], '#161414', '#54321D', 1.4);
          }

          return Math.min(shed.topY, peakY);
        },
      });

      // 3. Corrugated Lean-To Canopy Shed (right flank)
      portalParts.push({
        depth: isoPt(0.54, -0.30, 0).depth,
        draw: () => {
          for (const [pu, pv] of [
            [0.32, -0.52],
            [0.74, -0.52],
            [0.74, -0.06],
            [0.32, -0.06],
          ]) {
            drawLocalPipe(
              [
                [pu, pv, 0],
                [pu, pv, 9.2],
              ],
              1.6,
              '#6E4327'
            );
          }
          const aw0 = isoPt(0.26, -0.56, 11.2);
          const aw1 = isoPt(0.80, -0.56, 8.5);
          const aw2 = isoPt(0.80, -0.02, 8.5);
          const aw3 = isoPt(0.26, -0.02, 11.2);
          drawLocalPoly([aw0, aw1, aw2, aw3], '#637387', '#1E2329', 1.1);
          // Corrugation ribs on awning
          if (z >= 0.55) {
            ctx.strokeStyle = 'rgba(20, 25, 32, 0.4)';
            ctx.lineWidth = Math.max(0.7, 0.9 * z);
            for (let k = 1; k <= 4; k++) {
              const f = k / 5;
              const ra = isoPt(0.26, -0.56 + 0.54 * f, 11.2);
              const rb = isoPt(0.80, -0.56 + 0.54 * f, 8.5);
              ctx.beginPath();
              ctx.moveTo(ra.x, ra.y);
              ctx.lineTo(rb.x, rb.y);
              ctx.stroke();
            }
          }
          return Math.min(aw0.y, aw1.y);
        },
      });

      // 4. Wooden Crate & Rust Exhaust Pipe on Left Wall
      portalParts.push({
        depth: isoPt(-0.62, 0.52, 0).depth,
        draw: () => {
          drawLocalCrate(-0.58, 0.54, 0, 0.24, 5.5, '#9E6A40');
          drawLocalPipe(
            [
              [-0.60, 0.22, 4],
              [-0.72, 0.22, 4],
              [-0.72, 0.22, 0.5],
            ],
            2.0,
            '#B86A3E',
            '#DF8B57'
          );
          return isoPt(-0.58, 0.54, 5.5).y;
        },
      });

      // 5. Steel Rail Track + Loaded Copper Ore Minecart (front apron)
      portalParts.push({
        depth: isoPt(0.55, 0.22, 0).depth,
        draw: () => {
          // Wooden ties + parallel steel rails from portal to yard edge
          for (const ru of [0.30, 0.44, 0.58, 0.72]) {
            drawLocalPipe(
              [
                [ru, 0.06, 0.3],
                [ru, 0.36, 0.3],
              ],
              1.4,
              '#4D3220'
            );
          }
          drawLocalPipe(
            [
              [0.24, 0.12, 0.7],
              [0.80, 0.12, 0.7],
            ],
            1.2,
            '#8E9AA6',
            '#CBD5E1'
          );
          drawLocalPipe(
            [
              [0.24, 0.30, 0.7],
              [0.80, 0.30, 0.7],
            ],
            1.2,
            '#8E9AA6',
            '#CBD5E1'
          );

          // Animated roll subtly along rails when running
          const cartOff = animRunning ? Math.sin(timeSec * 1.8) * 0.08 : 0;
          const cu = 0.54 + cartOff;
          // Wheels
          for (const wu of [cu - 0.10, cu + 0.10]) {
            const wp = isoPt(wu, 0.28, 1.4);
            ctx.fillStyle = '#252A30';
            ctx.beginPath();
            ctx.arc(wp.x, wp.y, 1.9 * z, 0, Math.PI * 2);
            ctx.fill();
          }
          // Steel minecart tub
          const cart = drawLocalBox(cu - 0.15, 0.09, cu + 0.15, 0.33, 1.8, 5.5, '#3E4854', '#6E7D8C', '#515D6B', 'metal', outline);
          // Faceted copper ore mound heaped inside cart
          const oreCtr = isoPt(cu, 0.21, 7.6);
          const oreL = isoPt(cu - 0.11, 0.29, 7.2);
          const oreR = isoPt(cu + 0.11, 0.13, 7.2);
          const orePk = isoPt(cu, 0.21, 11.2);
          drawLocalPoly([oreL, oreR, orePk], '#DF7E48', '#3B1E10', 0.8);
          drawLocalPoly([oreL, oreCtr, orePk], '#F0A16E', '#3B1E10', 0.7);
          drawLocalPoly([oreCtr, oreR, orePk], '#B5582A', '#3B1E10', 0.7);
          return Math.min(cart.topY, orePk.y);
        },
      });

      portalParts.sort((a, c) => a.depth - c.depth);
      let topY = Infinity;
      for (const p of portalParts) topY = Math.min(topY, p.draw());
      topLabelY = topY - 6 * z;
      break;
    }

    case 'sand_extractor': {
      // Silica sand pit + pale cone pile + timber dredge shed + bucket ladder
      drawPad(ctx, sx, sy, dispW, dispH, z, '#C4AE77', '#DFCB96');

      // Recessed shallow silica pit on front-right half
      const p0 = isoPt(-0.04, -0.02, -2.5);
      const p1 = isoPt(0.42, -0.02, -2.5);
      const p2 = isoPt(0.42, 0.42, -2.5);
      const p3 = isoPt(-0.04, 0.42, -2.5);
      drawLocalPoly([p0, p1, p2, p3], '#9E8855', '#7B6940', 0.8);

      // Timber & galvanized pump/hopper shed on back-left
      const shed = drawLocalBox(-0.42, -0.42, 0.08, 0.08, 0, 11, '#CEB77F', '#9E8254', '#7B643E', 'wood', outline);
      const sPeakA = isoPt(-0.42, -0.17, 16);
      const sPeakB = isoPt(0.08, -0.17, 16);
      drawLocalPoly([shed.t00, shed.t10, sPeakB, sPeakA], '#78828E', 'rgba(20,22,26,0.45)', 0.8);
      drawLocalPoly([shed.t01, shed.t11, sPeakB, sPeakA], '#919CA8', 'rgba(20,22,26,0.45)', 0.8);

      // Inclined steel bucket-ladder dipping into the silica pit
      const ladTop = isoPt(0.04, -0.06, 14);
      const ladBot = isoPt(0.32, 0.28, -1);
      ctx.strokeStyle = '#58626E';
      ctx.lineWidth = Math.max(2.0, 2.8 * z);
      ctx.beginPath();
      ctx.moveTo(ladTop.x, ladTop.y);
      ctx.lineTo(ladBot.x, ladBot.y);
      ctx.stroke();

      // Animated scraper buckets climbing the dredge boom
      const bPhase = animRunning ? (timeSec * 1.4) % 1 : 0.2;
      ctx.fillStyle = '#D49B38';
      for (let i = 0; i < 3; i++) {
        const f = ((i / 3 + (1 - bPhase)) % 1) * 0.8 + 0.1;
        const bx = ladTop.x + (ladBot.x - ladTop.x) * f;
        const by = ladTop.y + (ladBot.y - ladTop.y) * f;
        ctx.fillRect(bx - 1.6 * z, by - 1.6 * z, 3.2 * z, 2.4 * z);
      }

      // Bright conical silica sand pile on front-left corner
      const sc0 = isoPt(-0.42, 0.18, 0);
      const sc1 = isoPt(-0.08, 0.14, 0);
      const sc2 = isoPt(-0.06, 0.44, 0);
      const sc3 = isoPt(-0.4, 0.44, 0);
      const scPk = isoPt(-0.24, 0.3, 8.5);
      drawLocalPoly([sc0, sc1, scPk], '#E6D49D');
      drawLocalPoly([sc1, sc2, scPk], '#C9B379');
      drawLocalPoly([sc2, sc3, scPk], '#D9C48A');
      drawLocalPoly([sc3, sc0, scPk], '#F0DFAA');

      topLabelY = Math.min(sPeakA.y, sPeakB.y) - 8 * z;
      break;
    }

    case 'clay_extractor': {
      // Wet terracotta clay basin + brick pug-mill shed + pivoting scoop excavator + molded clay stacks
      drawPad(ctx, sx, sy, dispW, dispH, z, '#7D4C3A', '#A86750');

      // Recessed glossy wet clay excavation pit on front-right
      const cp0 = isoPt(-0.04, -0.04, -3);
      const cp1 = isoPt(0.42, -0.04, -3);
      const cp2 = isoPt(0.42, 0.42, -3);
      const cp3 = isoPt(-0.04, 0.42, -3);
      drawLocalPoly([cp0, cp1, cp2, cp3], '#5C3123', '#3D1E15', 0.8);
      // Wet sheen highlight
      const sh0 = isoPt(0.06, 0.08, -2.8);
      const sh1 = isoPt(0.32, 0.28, -2.8);
      ctx.strokeStyle = 'rgba(235, 185, 160, 0.32)';
      ctx.lineWidth = Math.max(1.2, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(sh0.x, sh0.y);
      ctx.lineTo(sh1.x, sh1.y);
      ctx.stroke();

      // Red-brick pug-mill shed on back-left
      const kiln = drawLocalBox(-0.42, -0.42, 0.06, 0.06, 0, 12, '#A6624D', '#874937', '#633325', 'brick', outline);
      const kPeakA = isoPt(-0.42, -0.18, 17);
      const kPeakB = isoPt(0.06, -0.18, 17);
      drawLocalPoly([kiln.t00, kiln.t10, kPeakB, kPeakA], '#54463F', 'rgba(18,20,24,0.45)', 0.8);
      drawLocalPoly([kiln.t01, kiln.t11, kPeakB, kPeakA], '#6E5B52', 'rgba(18,20,24,0.45)', 0.8);

      // Molded wet terracotta clay brick stacks (front-left)
      drawLocalBox(-0.38, 0.16, -0.12, 0.4, 0, 4, '#B8694F', '#96513B', '#733B2A');
      drawLocalBox(-0.34, 0.2, -0.16, 0.36, 4, 3.2, '#C77559', '#A35B44', '#7E4230');

      // Pivoting iron scoop excavator dipping into the wet clay pit
      const pivot = isoPt(0.02, 0.04, 11);
      const digSwing = animRunning ? Math.sin(timeSec * 2.5) * 4.5 * z : 0;
      const elbowX = pivot.x + 7 * z;
      const elbowY = pivot.y - 6 * z + digSwing * 0.4;
      const scoopX = pivot.x + 12 * z;
      const scoopY = pivot.y + 4 * z + digSwing;
      ctx.strokeStyle = '#3B424B';
      ctx.lineWidth = Math.max(1.6, 2.2 * z);
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(scoopX, scoopY);
      ctx.stroke();
      ctx.fillStyle = '#D49B38';
      ctx.fillRect(scoopX - 2 * z, scoopY - 1 * z, 4 * z, 3 * z);

      topLabelY = Math.min(kPeakA.y, kPeakB.y) - 8 * z;
      break;
    }

    case 'water_pump': {
      const hx = waterWheelPos ? waterWheelPos.hx : sx;
      const hy = waterWheelPos ? waterWheelPos.hy : sy;
      const wx = waterWheelPos ? waterWheelPos.wx : sx + 22 * z;
      const wy = waterWheelPos ? waterWheelPos.wy : sy + 11 * z;
      const wyTop = waterWheelPos?.wyTop ?? sy + 11 * z;
      const inWater = waterWheelPos ? waterWheelPos.inWater : true;

      const dxFlat = wx - hx;
      const dyFlat = wyTop - hy;
      const elevDiff = Math.max(4 * z, wy - wyTop);
      const isDiagonal = Math.abs(dxFlat) < 4 * z || Math.abs(dyFlat) < 4 * z;
      const tWater = isDiagonal ? 0.8 : 0.72;
      const tEdge = 0.44;

      // Exact 2:1 isometric perpendicular shoreline unit vector for dual parallel intake pipes
      const shoreRawX = -dyFlat * 2;
      const shoreRawY = dxFlat * 0.5;
      const shoreLen = Math.hypot(shoreRawX, shoreRawY) || 1;
      const shoreUx = shoreRawX / shoreLen;
      const shoreUy = shoreRawY / shoreLen;

      const drawPumpHouse = () => {
        drawPad(ctx, hx, hy, 1, 1, z, '#4B5966', '#6E8496');

        // Underground discharge outlet collar on landward side
        const flatLen = Math.hypot(dxFlat, dyFlat) || 1;
        const backUx = -dxFlat / flatLen;
        const backUy = -dyFlat / flatLen;
        const outX = hx + backUx * 11 * z;
        const outY = hy + backUy * 6 * z;
        ctx.fillStyle = '#3B4854';
        ctx.strokeStyle = '#1E262E';
        ctx.lineWidth = Math.max(0.8, 1.0 * z);
        ctx.beginPath();
        ctx.ellipse(outX, outY, 3.0 * z, 1.6 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const box = drawIsoBoxTextured(ctx, {
          cx: hx,
          cy: hy,
          wTiles: 0.72,
          hTiles: 0.72,
          heightPx: 12,
          z,
          topCol: '#587A94',
          leftCol: '#7B4E3D',
          rightCol: '#5C3A2D',
          texture: 'brick',
          outline,
        });
        const gableDir = dxFlat * dyFlat >= 0;
        drawGableRoof(ctx, box, 6, z, '#4A6B82', '#6D8599', gableDir);

        // Pressurized steel surge dome & brass gauge on pump house
        const domeX = hx + backUx * 3.5 * z;
        const domeY = hy + backUy * 2.0 * z - 12 * z;
        drawIsoCylinder(ctx, domeX, domeY, 4.2, 2.3, 6.5, z, '#3D5D75', '#6893B2', 1.2);
        ctx.fillStyle = animRunning ? '#6EE7B7' : '#8596A6';
        ctx.beginPath();
        ctx.arc(domeX, domeY - 7.2 * z, 1.4 * z, 0, Math.PI * 2);
        ctx.fill();

        // Compact mechanical flywheel on side of pump house
        const fwX = hx + shoreUx * 7.5 * z;
        const fwY = hy + shoreUy * 7.5 * z - 6.5 * z;
        ctx.save();
        ctx.translate(fwX, fwY);
        ctx.rotate(animRunning ? timeSec * 3.6 : 0.4);
        ctx.strokeStyle = '#2B3138';
        ctx.lineWidth = Math.max(1.4, 2.2 * z);
        ctx.beginPath();
        ctx.arc(0, 0, 4.2 * z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(1.0, 1.4 * z);
        ctx.beginPath();
        ctx.arc(0, 0, 3.8 * z, 0, Math.PI * 2);
        ctx.moveTo(-3.8 * z, 0);
        ctx.lineTo(3.8 * z, 0);
        ctx.moveTo(0, -3.8 * z);
        ctx.lineTo(0, 3.8 * z);
        ctx.stroke();
        ctx.restore();

        // Steam / priming exhaust vent puffs when actively pumping
        if (showParticles) {
          for (let p = 0; p < 2; p++) {
            const ph = (timeSec * 0.8 + p * 0.5) % 1;
            ctx.fillStyle = `rgba(220, 238, 250, ${0.42 * (1 - ph)})`;
            ctx.beginPath();
            ctx.arc(
              domeX + Math.sin(timeSec * 2 + p) * 1.5 * z,
              domeY - (9 + ph * 8) * z,
              (1.3 + ph * 1.6) * z,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }

        return box.topPt.y - 10 * z;
      };

      const drawSuctionPipes = () => {
        const pipeOffsets = [-2.4 * z, 2.4 * z];

        // Riverbank iron stanchion support bracket at shoreline edge
        const edgeX = hx + dxFlat * tEdge;
        const edgeY = hy + dyFlat * tEdge;
        const edgeTopY = edgeY - 7.8 * z;
        ctx.strokeStyle = '#2B333C';
        ctx.lineWidth = Math.max(1.4, 2.0 * z);
        ctx.beginPath();
        ctx.moveTo(edgeX - shoreUx * 3.2 * z, edgeY - shoreUy * 3.2 * z + 1 * z);
        ctx.lineTo(edgeX - shoreUx * 3.2 * z, edgeTopY - shoreUy * 3.2 * z);
        ctx.moveTo(edgeX + shoreUx * 3.2 * z, edgeY + shoreUy * 3.2 * z + 1 * z);
        ctx.lineTo(edgeX + shoreUx * 3.2 * z, edgeTopY + shoreUy * 3.2 * z);
        // Crossbeam cradle under both pipes
        ctx.moveTo(edgeX - shoreUx * 3.6 * z, edgeTopY - shoreUy * 3.6 * z);
        ctx.lineTo(edgeX + shoreUx * 3.6 * z, edgeTopY + shoreUy * 3.6 * z);
        ctx.stroke();

        // Draw pipes sorted back-to-front by their screen Y
        const sortedOffsets = [...pipeOffsets].sort((a, bOff) => a * shoreUy - bOff * shoreUy);

        for (let idx = 0; idx < sortedOffsets.length; idx++) {
          const lat = sortedOffsets[idx];
          const p0x = hx + dxFlat * 0.16 + shoreUx * lat;
          const p0y = hy + dyFlat * 0.16 + shoreUy * lat - 9.2 * z;
          const p1x = hx + dxFlat * tWater + shoreUx * lat;
          const p1y = hy + dyFlat * tWater + shoreUy * lat - 6.2 * z;
          const surfY = hy + dyFlat * tWater + shoreUy * lat + elevDiff;
          const subY = inWater ? surfY + 1.8 * z : surfY - 2.0 * z;

          // Water suction ripples around each submerged intake pipe
          if (inWater) {
            if (fx.showAmbientAnimations) {
              const pulse = animRunning ? (timeSec * 1.3 + idx * 0.45) % 1 : 0.25;
              ctx.strokeStyle = `rgba(176, 228, 255, ${animRunning ? 0.65 - pulse * 0.45 : 0.32})`;
              ctx.lineWidth = Math.max(0.9, 1.2 * z);
              ctx.beginPath();
              ctx.ellipse(
                p1x,
                surfY + 0.5 * z,
                (3.2 + pulse * 4.2) * z,
                (1.6 + pulse * 2.1) * z,
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
            }

            // Frothy intake vortex ring right where pipe enters water
            ctx.fillStyle = animRunning ? 'rgba(210, 242, 255, 0.72)' : 'rgba(130, 185, 218, 0.45)';
            ctx.beginPath();
            ctx.ellipse(p1x, surfY + 0.4 * z, 2.7 * z, 1.35 * z, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Vertical submerged intake shaft (outer dark casing)
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#1E262E';
          ctx.lineWidth = Math.max(2.6, 3.6 * z);
          ctx.beginPath();
          ctx.moveTo(p0x, p0y);
          ctx.lineTo(p1x, p1y);
          ctx.lineTo(p1x, subY);
          ctx.stroke();

          // Steel-slate pipe body
          ctx.strokeStyle = '#566C7E';
          ctx.lineWidth = Math.max(1.7, 2.4 * z);
          ctx.beginPath();
          ctx.moveTo(p0x, p0y);
          ctx.lineTo(p1x, p1y);
          ctx.lineTo(p1x, subY);
          ctx.stroke();

          // Specular metallic highlight strip
          ctx.strokeStyle = '#92B0C7';
          ctx.lineWidth = Math.max(0.6, 0.85 * z);
          ctx.beginPath();
          ctx.moveTo(p0x - 0.5 * z, p0y - 0.5 * z);
          ctx.lineTo(p1x - 0.5 * z, p1y - 0.5 * z);
          ctx.lineTo(p1x - 0.5 * z, surfY - 0.5 * z);
          ctx.stroke();

          // Animated upward water-flow pulse ring when pumping
          if (animRunning && inWater) {
            const flowT = (timeSec * 1.45 + idx * 0.5) % 1;
            let fxPtX = p1x;
            let fxPtY = surfY;
            if (flowT < 0.55) {
              const u = flowT / 0.55;
              fxPtX = p1x;
              fxPtY = surfY + (p1y - surfY) * u;
            } else {
              const u = (flowT - 0.55) / 0.45;
              fxPtX = p1x + (p0x - p1x) * u;
              fxPtY = p1y + (p0y - p1y) * u;
            }
            ctx.fillStyle = 'rgba(120, 215, 255, 0.88)';
            ctx.beginPath();
            ctx.arc(fxPtX, fxPtY, 1.15 * z, 0, Math.PI * 2);
            ctx.fill();
          }

          // Bolted manifold flange at pump outlet + 90-degree elbow flange + brass collar
          ctx.fillStyle = '#C49A57';
          ctx.strokeStyle = '#2B2012';
          ctx.lineWidth = Math.max(0.6, 0.8 * z);
          for (const [fxP, fyP] of [
            [p0x, p0y],
            [p1x, p1y],
            [p1x, (p1y + surfY) * 0.5],
          ]) {
            ctx.beginPath();
            ctx.arc(fxP, fyP, 1.55 * z, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Water surface refraction tint over the submerged lower tip
          if (inWater) {
            ctx.fillStyle = 'rgba(34, 92, 134, 0.55)';
            ctx.fillRect(p1x - 2.0 * z, surfY + 0.3 * z, 4.0 * z, 2.0 * z);
          }
        }
      };

      if (dyFlat >= 0) {
        topLabelY = drawPumpHouse();
        drawSuctionPipes();
      } else {
        drawSuctionPipes();
        topLabelY = drawPumpHouse();
      }
      break;
    }

    case 'oil_pump': {
      // 2x2 Steel Lattice Oil Derrick sitting directly in the connected crude oil pool:
      // no grass pad — submerged concrete/steel pier footings, oil meniscus ripples, subsurface pipes,
      // raised work deck with orange safety railings, stairs, orange mud-pump unit, and tall lattice derrick tower
      const drawOilRing = (lu: number, lv: number, rx: number, ry: number, phase = 0) => {
        const rp = isoPt(lu, lv, 0.2);
        ctx.fillStyle = 'rgba(4, 5, 8, 0.72)';
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rx * z, ry * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(64, 138, 145, 0.34)';
        ctx.lineWidth = Math.max(0.8, 1.0 * z);
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, (rx + 1.4) * z, (ry + 0.8) * z, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (animRunning) {
          const pulse = (timeSec * 0.75 + phase) % 1;
          ctx.strokeStyle = `rgba(140, 175, 208, ${(1 - pulse) * 0.42})`;
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, (rx + pulse * 5.2) * z, (ry + pulse * 2.7) * z, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      };

      // Glossy crude oil eddies & petrol sheen pooling around the wellhead and pipe intakes
      drawOilRing(-0.25, -0.25, 11.5, 6.2, 0.0);
      drawOilRing(-0.25, 0.76, 5.2, 2.8, 0.35);
      drawOilRing(0.76, 0.10, 5.2, 2.8, 0.68);

      // Subsurface steel extraction pipes plunging directly into the crude oil pool
      drawLocalPipe(
        [
          [-0.25, -0.02, 4.4],
          [-0.25, 0.74, 3.6],
          [-0.25, 0.78, -0.4],
        ],
        2.3,
        '#8B98A6',
        '#CFD9E3'
      );
      drawLocalPipe(
        [
          [0.42, 0.10, 4.8],
          [0.74, 0.10, 3.6],
          [0.78, 0.10, -0.4],
        ],
        2.2,
        '#7A8794',
        '#B8C4D0'
      );

      // Depth-sorted sub-assemblies: elevated derrick + deck vs orange mud-pump unit vs front stairs
      const rigParts: Array<{ depth: number; draw: () => number }> = [];

      // 1. Orange Mud-Pump / Power Skid on compact concrete-and-steel pier rising from the oil
      rigParts.push({
        depth: isoPt(0.50, -0.32, 4.8).depth,
        draw: () => {
          drawLocalBox(0.14, -0.78, 0.82, 0.0, 0, 4.8, '#4E5863', '#363E47', '#262C33', 'stone', outline);
          drawLocalBox(0.18, -0.68, 0.80, -0.02, 4.8, 1.8, '#5E6B78', '#454F59', '#323A42', 'metal');
          const pump = drawLocalBox(0.24, -0.62, 0.72, -0.10, 6.6, 6.5, '#E08A52', '#BA6836', '#8C4B24', 'metal', outline);
          // Rear accumulator/exhaust tanks behind pump
          const tA = isoPt(0.68, -0.72, 4.8);
          drawIsoCylinder(ctx, tA.x, tA.y, 2.6, 1.4, 9.5, z, '#7A8794', '#A6B2BF', 0);
          // Transfer manifold pipe connecting mud-pump to derrick wellhead
          drawLocalPipe(
            [
              [0.32, -0.12, 8.5],
              [0.32, 0.12, 7.2],
              [-0.18, 0.12, 7.2],
              [-0.18, -0.18, 7.2],
            ],
            2.1,
            '#96A3B0',
            '#D4DEE8'
          );
          return pump.topY;
        },
      });

      // 2. Elevated Steel Derrick Work Deck & Tall Tapered Lattice Tower standing in the oil
      rigParts.push({
        depth: isoPt(-0.24, -0.24, 4.8).depth,
        draw: () => {
          // 4 concrete/steel pier footings rising out of the oil + support legs beneath work deck
          const legCoords: Array<[number, number]> = [
            [-0.64, -0.64],
            [0.14, -0.64],
            [0.14, 0.14],
            [-0.64, 0.14],
          ];
          const sortedLegs = legCoords
            .map(([lu, lv]) => ({ lu, lv, depth: isoPt(lu, lv, 0).depth }))
            .sort((a, c) => a.depth - c.depth);
          for (const lg of sortedLegs.slice(0, 2)) {
            drawLocalBox(lg.lu - 0.08, lg.lv - 0.08, lg.lu + 0.08, lg.lv + 0.08, 0, 2.4, '#4B5561', '#353C45', '#252A30', 'stone');
            drawLocalPipe(
              [
                [lg.lu, lg.lv, 2.2],
                [lg.lu, lg.lv, 15],
              ],
              2.1,
              '#495562'
            );
          }
          // Central wellhead collar & casing riser plunging straight into the oil pool
          drawLocalBox(-0.37, -0.37, -0.13, -0.13, 0, 3.0, '#46515E', '#313842', '#232830', 'metal', outline);
          drawLocalPipe(
            [
              [-0.25, -0.25, 0.5],
              [-0.25, -0.25, 15.2],
            ],
            3.0,
            '#667482',
            '#B8C4D0'
          );
          for (const lg of sortedLegs.slice(2)) {
            drawLocalBox(lg.lu - 0.08, lg.lv - 0.08, lg.lu + 0.08, lg.lv + 0.08, 0, 2.4, '#566270', '#3C454F', '#293038', 'stone');
            drawLocalPipe(
              [
                [lg.lu, lg.lv, 2.2],
                [lg.lu, lg.lv, 15],
              ],
              2.2,
              '#637180'
            );
          }

          // Steel work deck platform
          const deck = drawLocalBox(-0.68, -0.68, 0.18, 0.18, 14.8, 2.0, '#788694', '#505D6B', '#3A434D', 'metal', outline);

          // Orange-copper perimeter safety railings on deck
          const railCorners: Array<[number, number]> = [
            [-0.66, -0.66],
            [0.16, -0.66],
            [0.16, 0.16],
            [-0.66, 0.16],
          ];
          const drawRailingSeg = (a: [number, number], c: [number, number]) => {
            drawLocalPipe(
              [
                [a[0], a[1], 16.8],
                [a[0], a[1], 20.2],
                [c[0], c[1], 20.2],
                [c[0], c[1], 16.8],
              ],
              1.1,
              '#D9844E',
              '#F2A875'
            );
          };
          // Back railings first, then tower, then front railings
          const railEdges: Array<{ a: [number, number]; c: [number, number]; depth: number }> = [];
          for (let i = 0; i < 4; i++) {
            const a = railCorners[i];
            const c = railCorners[(i + 1) % 4];
            railEdges.push({ a, c, depth: isoPt((a[0] + c[0]) * 0.5, (a[1] + c[1]) * 0.5, 17).depth });
          }
          railEdges.sort((a, c) => a.depth - c.depth);
          drawRailingSeg(railEdges[0].a, railEdges[0].c);
          drawRailingSeg(railEdges[1].a, railEdges[1].c);

          // Tall Tapered Steel Lattice Derrick Tower (elev 16.8 -> 52)
          const tiers = [
            { r: 0.30, e: 16.8 },
            { r: 0.22, e: 29.0 },
            { r: 0.15, e: 40.5 },
            { r: 0.09, e: 52.0 },
          ];
          const cu = -0.25;
          const cv = -0.25;
          const tierPts = tiers.map((tr) => [
            isoPt(cu - tr.r, cv - tr.r, tr.e),
            isoPt(cu + tr.r, cv - tr.r, tr.e),
            isoPt(cu + tr.r, cv + tr.r, tr.e),
            isoPt(cu - tr.r, cv + tr.r, tr.e),
          ]);

          const drawStrut = (pA: { x: number; y: number }, pB: { x: number; y: number }, col: string, w: number) => {
            ctx.strokeStyle = '#1B2026';
            ctx.lineWidth = Math.max(1.5, (w + 0.9) * z);
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
            ctx.strokeStyle = col;
            ctx.lineWidth = Math.max(0.9, w * z);
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
          };

          const legOrder = [0, 1, 2, 3].sort((a, c) => tierPts[0][a].depth - tierPts[0][c].depth);
          // Back 2 corner legs
          for (const idx of legOrder.slice(0, 2)) {
            drawStrut(tierPts[0][idx], tierPts[3][idx], '#5A6775', 1.8);
          }

          // Lattice X-bracing & horizontal girts across all 3 vertical bays
          for (let tIdx = 0; tIdx < 3; tIdx++) {
            const bot = tierPts[tIdx];
            const top = tierPts[tIdx + 1];
            for (let i = 0; i < 4; i++) {
              const j = (i + 1) % 4;
              drawStrut(bot[i], top[j], '#4B5763', 1.0);
              drawStrut(bot[j], top[i], '#4B5763', 1.0);
              drawStrut(top[i], top[j], '#7C8B9B', 1.3);
            }
          }

          // Central spinning kelly / drill string rod plunging into rotary table
          const drillY = animRunning ? Math.sin(timeSec * 8) * 1.4 * z : 0;
          const kellyTop = isoPt(cu, cv, 51);
          const kellyBot = isoPt(cu, cv, 16.8);
          ctx.strokeStyle = '#D6E0EB';
          ctx.lineWidth = Math.max(1.8, 2.5 * z);
          ctx.beginPath();
          ctx.moveTo(kellyTop.x, kellyTop.y);
          ctx.lineTo(kellyBot.x, kellyBot.y + drillY * 0.4);
          ctx.stroke();

          // Front 2 corner legs on top of drill string
          for (const idx of legOrder.slice(2)) {
            drawStrut(tierPts[0][idx], tierPts[3][idx], '#8897A8', 2.0);
          }

          // Side access ladder up right flank of derrick
          drawLocalPipe(
            [
              [cu + 0.30, cv + 0.04, 16.8],
              [cu + 0.10, cv + 0.04, 51.0],
            ],
            1.1,
            '#505B66'
          );

          // Copper-orange crown block cap at apex
          const crown = drawLocalBox(cu - 0.11, cv - 0.11, cu + 0.11, cv + 0.11, 52, 3.2, '#E08A52', '#BA6836', '#8C4B24', 'metal', outline);

          // Front railings
          drawRailingSeg(railEdges[2].a, railEdges[2].c);
          drawRailingSeg(railEdges[3].a, railEdges[3].c);

          return Math.min(deck.topY, crown.topY);
        },
      });

      // 3. Diagonal Access Stairs from steel landing pier in the oil up to work deck front edge
      rigParts.push({
        depth: isoPt(0.14, 0.38, 8).depth,
        draw: () => {
          drawLocalBox(0.05, 0.50, 0.31, 0.70, 0, 2.4, '#566270', '#3C454F', '#293038', 'metal');
          drawLocalPipe(
            [
              [0.12, 0.56, 2.4],
              [0.12, 0.14, 16.0],
            ],
            1.6,
            '#6B7885',
            '#A6B2BF'
          );
          drawLocalPipe(
            [
              [0.24, 0.56, 2.4],
              [0.24, 0.14, 16.0],
            ],
            1.6,
            '#54606B'
          );
          for (let s = 1; s <= 5; s++) {
            const f = s / 6;
            const sv = 0.56 - 0.42 * f;
            const se = 2.4 + 13.6 * f;
            drawLocalPipe(
              [
                [0.12, sv, se],
                [0.24, sv, se],
              ],
              1.1,
              '#9CA8B5'
            );
          }
          return isoPt(0.18, 0.14, 16).y;
        },
      });

      rigParts.sort((a, c) => a.depth - c.depth);
      let topY = Infinity;
      for (const p of rigParts) topY = Math.min(topY, p.draw());
      topLabelY = topY - 7 * z;
      break;
    }

    case 'advanced_mineral_extractor': {
      // Era 6 Deep-Core Borehole Rig: Titanium alloy deck + cryo silos + quad-strut laser/auger gantry
      drawPad(ctx, sx, sy, dispW, dispH, z, '#303B47', '#6C849E');

      // Reinforced perimeter deck platform & ribbed control module (back-left)
      drawLocalBox(-0.84, -0.84, 0.84, 0.84, 0, 2.2, '#3D4B5B', '#2F3A47', '#232C36', 'metal');
      const ctrl = drawLocalBox(-0.78, -0.78, -0.14, -0.22, 2.2, 13, '#61778F', '#465668', '#333F4D', 'metal', outline);
      // Glowing cyan diagnostic strip on control pod
      const ledA = isoPt(-0.72, -0.21, 11);
      const ledB = isoPt(-0.2, -0.21, 11);
      ctx.strokeStyle = running ? '#6CC4DF' : '#3C5463';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(ledA.x, ledA.y);
      ctx.lineTo(ledB.x, ledB.y);
      ctx.stroke();

      // Twin pressurized cryo-coolant canisters on back-right & front-left
      const cryoA = isoPt(0.56, -0.56, 2.2);
      const cryoB = isoPt(-0.56, 0.56, 2.2);
      const cryos = [cryoA, cryoB].sort((a, c) => a.depth - c.depth);
      for (const cp of cryos) {
        drawIsoCylinder(ctx, cp.x, cp.y, 5.2, 3.0, 15, z, '#536A80', '#7AB3C9', 2);
      }

      // Central borehole collar ring
      const boreCenter = isoPt(0.16, 0.16, 2.6);
      ctx.fillStyle = '#14191F';
      ctx.beginPath();
      ctx.ellipse(boreCenter.x, boreCenter.y, 9.5 * z, 5.2 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = running ? '#E5B756' : '#5E6E80';
      ctx.lineWidth = Math.max(1.5, 2.0 * z);
      ctx.stroke();

      // Illuminated borehole glow & spinning helical core auger when running
      if (showParticles) {
        const pulse = 0.65 + Math.sin(timeSec * 6) * 0.25;
        ctx.fillStyle = `rgba(108, 196, 223, ${pulse * 0.45})`;
        ctx.beginPath();
        ctx.ellipse(boreCenter.x, boreCenter.y, 6.2 * z, 3.4 * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Quad-strut steel gantry converging at central drill crown
      const crown = isoPt(0.16, 0.16, 31);
      const feet = [
        isoPt(-0.18, -0.18, 2.2),
        isoPt(0.52, -0.18, 2.2),
        isoPt(0.52, 0.52, 2.2),
        isoPt(-0.18, 0.52, 2.2),
      ].sort((a, c) => a.depth - c.depth);

      // Draw back 2 legs behind drill column, then drill column, then front 2 legs
      ctx.strokeStyle = '#738A9E';
      ctx.lineWidth = Math.max(1.8, 2.4 * z);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(feet[i].x, feet[i].y);
        ctx.lineTo(crown.x, crown.y);
        ctx.stroke();
      }

      // Central rotating drill column & helical auger ribs
      ctx.strokeStyle = '#9FB3C8';
      ctx.lineWidth = Math.max(3.0, 4.4 * z);
      ctx.beginPath();
      ctx.moveTo(crown.x, crown.y);
      ctx.lineTo(boreCenter.x, boreCenter.y);
      ctx.stroke();

      const augerPhase = animRunning ? (timeSec * 3.5) % 1 : 0.25;
      ctx.strokeStyle = running ? '#E5B756' : '#5B6978';
      ctx.lineWidth = Math.max(1.1, 1.5 * z);
      for (let k = 0; k < 4; k++) {
        const f = ((k / 4 + augerPhase) % 1) * 0.8 + 0.1;
        const ay = crown.y + (boreCenter.y - crown.y) * f;
        ctx.beginPath();
        ctx.moveTo(crown.x - 3 * z, ay - 1.5 * z);
        ctx.lineTo(crown.x + 3 * z, ay + 1.5 * z);
        ctx.stroke();
      }

      ctx.strokeStyle = '#8DA5BA';
      ctx.lineWidth = Math.max(1.8, 2.4 * z);
      for (let i = 2; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(feet[i].x, feet[i].y);
        ctx.lineTo(crown.x, crown.y);
        ctx.stroke();
      }

      // Drill crown cap ring
      ctx.fillStyle = '#4B5B6E';
      ctx.strokeStyle = '#E5B756';
      ctx.lineWidth = Math.max(1.0, 1.3 * z);
      ctx.beginPath();
      ctx.ellipse(crown.x, crown.y, 5.5 * z, 3.0 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      topLabelY = Math.min(crown.y, ctrl.topY) - 9 * z;
      break;
    }

    // --- PROCESSING ---
    case 'sawmill': {
      const dispDir = ((b.rotation + camRot) % 4) as Direction;
      const hw = (TILE_W / 2) * z * 0.86;
      const hh = (TILE_H / 2) * z * 0.86;

      const rotUV = (lu: number, lv: number): [number, number] => {
        if (dispDir === 0) return [lu, lv];
        if (dispDir === 1) return [-lv, lu];
        if (dispDir === 2) return [-lu, -lv];
        return [lv, -lu];
      };

      const isoPt = (lu: number, lv: number, elevPx = 0) => {
        const [u, v] = rotUV(lu, lv);
        return {
          x: sx + (u - v) * hw,
          y: sy + (u + v) * hh - elevPx * z,
          depth: u + v,
        };
      };

      // Shed & yard bounds strictly inside 2x2 ([-1, 1] x [-1, 1])
      const u0 = -0.82;
      const u1 = 0.72;
      const v0 = -0.14;
      const v1 = 0.86;
      const uMid = (u0 + u1) * 0.5;
      const vMid = (v0 + v1) * 0.5;
      const wallH = 14;
      const peakH = 9.5;
      const centerDepth = isoPt(uMid, vMid, 0).depth;
      const centerPt = isoPt(uMid, vMid, 0);

      // Determine painter's order for log chute vs main shed
      const chuteBehindShed = isoPt(0.34, -0.55, 0).depth < isoPt(0.34, vMid, 0).depth;

      const drawYardAndApron = () => {
        drawPad(ctx, sx, sy, dispW, dispH, z, '#52493A', '#756650');
        // Small gravel/dirt path apron leading out from doorway on front gable (lu = u1)
        const a0 = isoPt(u1, 0.24, 0);
        const a1 = isoPt(0.98, 0.24, 0);
        const a2 = isoPt(0.98, 0.58, 0);
        const a3 = isoPt(u1, 0.58, 0);
        ctx.fillStyle = '#877863';
        ctx.beginPath();
        ctx.moveTo(a0.x, a0.y);
        ctx.lineTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.lineTo(a3.x, a3.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#635645';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.stroke();
      };

      const drawLogChuteAndTrestle = () => {
        const chU = 0.34;
        const chHalfW = 0.14;
        const lvIn = 0.08;
        const lvOut = -0.92;
        const elevIn = 17.5;
        const elevOut = 19.2;

        // Ground shadow under trestle
        if (fx.showShadows) {
          const s0 = isoPt(chU - 0.22, -0.16, 0);
          const s1 = isoPt(chU + 0.24, -0.16, 0);
          const s2 = isoPt(chU + 0.24, -0.9, 0);
          const s3 = isoPt(chU - 0.22, -0.9, 0);
          ctx.fillStyle = 'rgba(10, 14, 20, 0.24)';
          ctx.beginPath();
          ctx.moveTo(s0.x + 3 * z, s0.y + 2 * z);
          ctx.lineTo(s1.x + 4 * z, s1.y + 2 * z);
          ctx.lineTo(s2.x + 5 * z, s2.y + 2 * z);
          ctx.lineTo(s3.x + 3 * z, s3.y + 2 * z);
          ctx.closePath();
          ctx.fill();
        }

        const drawTrestleBent = (lvPos: number, elevTop: number) => {
          const legFootL = isoPt(chU - 0.2, lvPos, 0);
          const legFootR = isoPt(chU + 0.2, lvPos, 0);
          const legTopL = isoPt(chU - 0.12, lvPos, elevTop - 1.5);
          const legTopR = isoPt(chU + 0.12, lvPos, elevTop - 1.5);
          const midL = isoPt(chU - 0.16, lvPos, elevTop * 0.48);
          const midR = isoPt(chU + 0.16, lvPos, elevTop * 0.48);

          ctx.strokeStyle = '#3B342D';
          ctx.lineWidth = Math.max(1.8, 2.5 * z);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(legFootL.x, legFootL.y);
          ctx.lineTo(legTopL.x, legTopL.y);
          ctx.moveTo(legFootR.x, legFootR.y);
          ctx.lineTo(legTopR.x, legTopR.y);
          ctx.moveTo(midL.x, midL.y);
          ctx.lineTo(midR.x, midR.y);
          ctx.moveTo(legTopL.x, legTopL.y);
          ctx.lineTo(legTopR.x, legTopR.y);
          ctx.stroke();

          ctx.strokeStyle = '#574D42';
          ctx.lineWidth = Math.max(0.8, 1.1 * z);
          ctx.beginPath();
          ctx.moveTo(legFootL.x, legFootL.y);
          ctx.lineTo(midR.x, midR.y);
          ctx.moveTo(legFootR.x, legFootR.y);
          ctx.lineTo(midL.x, midL.y);
          ctx.stroke();
        };

        // Sort bents back-to-front
        const bents: [number, number][] = [
          [-0.82, 19.0],
          [-0.46, 18.3],
        ];
        bents.sort((a, b2) => isoPt(chU, a[0], 0).depth - isoPt(chU, b2[0], 0).depth);
        for (const [lvB, elB] of bents) {
          drawTrestleBent(lvB, elB);
        }

        // Diagonal knee struts connecting shed wall to trestle
        const strutBaseL = isoPt(chU - chHalfW, -0.14, 10.5);
        const strutTopL = isoPt(chU - chHalfW, -0.46, 17.5);
        const strutBaseR = isoPt(chU + chHalfW, -0.14, 10.5);
        const strutTopR = isoPt(chU + chHalfW, -0.46, 17.5);
        ctx.strokeStyle = '#3B342D';
        ctx.lineWidth = Math.max(1.5, 2.0 * z);
        ctx.beginPath();
        ctx.moveTo(strutBaseL.x, strutBaseL.y);
        ctx.lineTo(strutTopL.x, strutTopL.y);
        ctx.moveTo(strutBaseR.x, strutBaseR.y);
        ctx.lineTo(strutTopR.x, strutTopR.y);
        ctx.stroke();

        // Trough rails (back rail, recessed trough bed, log, front rail)
        const sideAFront = isoPt(chU - chHalfW, lvOut, 0).depth > isoPt(chU + chHalfW, lvOut, 0).depth;
        const backRailU = sideAFront ? chU + chHalfW : chU - chHalfW;
        const frontRailU = sideAFront ? chU - chHalfW : chU + chHalfW;

        const drawRail = (uRail: number, col: string) => {
          const rInTop = isoPt(uRail, lvIn, elevIn + 1.2);
          const rOutTop = isoPt(uRail, lvOut, elevOut + 1.2);
          const rOutBot = isoPt(uRail, lvOut, elevOut - 1.6);
          const rInBot = isoPt(uRail, lvIn, elevIn - 1.6);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(rInTop.x, rInTop.y);
          ctx.lineTo(rOutTop.x, rOutTop.y);
          ctx.lineTo(rOutBot.x, rOutBot.y);
          ctx.lineTo(rInBot.x, rInBot.y);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#241F1A';
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          ctx.stroke();
        };

        // Back rail
        drawRail(backRailU, '#3D362F');

        // Trough floor
        const f0 = isoPt(chU - chHalfW, lvIn, elevIn - 0.8);
        const f1 = isoPt(chU + chHalfW, lvIn, elevIn - 0.8);
        const f2 = isoPt(chU + chHalfW, lvOut, elevOut - 0.8);
        const f3 = isoPt(chU - chHalfW, lvOut, elevOut - 0.8);
        ctx.fillStyle = '#2B2621';
        ctx.beginPath();
        ctx.moveTo(f0.x, f0.y);
        ctx.lineTo(f1.x, f1.y);
        ctx.lineTo(f2.x, f2.y);
        ctx.lineTo(f3.x, f3.y);
        ctx.closePath();
        ctx.fill();

        // Timber log resting in chute (subtle feed motion when running)
        const feedPulse = animRunning ? Math.sin(timeSec * 3.5) * 0.025 : 0;
        const logLvStart = lvIn - 0.04 + feedPulse;
        const logLvEnd = lvOut - 0.05 + feedPulse;
        const logP0 = isoPt(chU, logLvStart, elevIn + 2.2);
        const logP1 = isoPt(chU, logLvEnd, elevOut + 2.2);
        const logRad = 3.2 * z;

        // Cylindrical log stroke + wood highlight
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#4A423A';
        ctx.lineWidth = logRad * 2.15;
        ctx.beginPath();
        ctx.moveTo(logP0.x, logP0.y);
        ctx.lineTo(logP1.x, logP1.y);
        ctx.stroke();

        ctx.strokeStyle = '#857C70';
        ctx.lineWidth = logRad * 1.65;
        ctx.beginPath();
        ctx.moveTo(logP0.x, logP0.y - 0.5 * z);
        ctx.lineTo(logP1.x, logP1.y - 0.5 * z);
        ctx.stroke();

        ctx.strokeStyle = '#A69B8C';
        ctx.lineWidth = logRad * 0.65;
        ctx.beginPath();
        ctx.moveTo(logP0.x, logP0.y - 1.3 * z);
        ctx.lineTo(logP1.x, logP1.y - 1.3 * z);
        ctx.stroke();

        // Cut end grain circle at outer tip
        ctx.fillStyle = '#B8956A';
        ctx.strokeStyle = '#3B3228';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.beginPath();
        ctx.arc(logP1.x, logP1.y, logRad * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Heavy dark-timber roller collars/clamps over the log
        for (const collarLv of [-0.36, -0.74]) {
          const cTop = isoPt(chU, collarLv, elevOut + 2.4);
          ctx.fillStyle = '#4F4034';
          ctx.strokeStyle = '#241D17';
          ctx.lineWidth = Math.max(0.9, 1.1 * z);
          ctx.beginPath();
          ctx.ellipse(cTop.x, cTop.y, 4.4 * z, 4.2 * z, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#6E5B4B';
          ctx.lineWidth = Math.max(0.8, 1.0 * z);
          ctx.beginPath();
          ctx.arc(cTop.x, cTop.y - 0.6 * z, 2.8 * z, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }

        // Front rail
        drawRail(frontRailU, '#4E463D');
        ctx.lineCap = 'butt';
      };

      const drawMillShedAndRoof = () => {
        // Shed drop shadow
        if (fx.showShadows) {
          const sh0 = isoPt(u0, v0, 0);
          const sh1 = isoPt(u1, v0, 0);
          const sh2 = isoPt(u1, v1, 0);
          const sh3 = isoPt(u0, v1, 0);
          ctx.fillStyle = 'rgba(10, 14, 20, 0.30)';
          ctx.beginPath();
          ctx.moveTo(sh3.x + 3 * z, sh3.y + 2 * z);
          ctx.lineTo(sh2.x + 7 * z, sh2.y + 4 * z);
          ctx.lineTo(sh1.x + 8 * z, sh1.y + 2 * z);
          ctx.lineTo(sh0.x + 3 * z, sh0.y);
          ctx.closePath();
          ctx.fill();
        }

        const drawLongWall = (lvSide: number) => {
          const b0 = isoPt(u0, lvSide, 0);
          const b1 = isoPt(u1, lvSide, 0);
          const t1 = isoPt(u1, lvSide, wallH);
          const t0 = isoPt(u0, lvSide, wallH);
          const midX = (b0.x + b1.x) * 0.5;
          const isSunlit = midX < centerPt.x;

          // Base plank color
          ctx.fillStyle = isSunlit ? '#9E542E' : '#733B1F';
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.lineTo(t0.x, t0.y);
          ctx.closePath();
          ctx.fill();

          // Vertical plank seams
          if (showDetails) {
            ctx.strokeStyle = 'rgba(38, 18, 8, 0.36)';
            ctx.lineWidth = Math.max(0.6, 0.8 * z);
            for (let i = 1; i < 15; i++) {
              const frac = i / 15;
              const lu = u0 + (u1 - u0) * frac;
              const pb = isoPt(lu, lvSide, 0.8);
              const pt = isoPt(lu, lvSide, wallH - 0.8);
              ctx.beginPath();
              ctx.moveTo(pb.x, pb.y);
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();
            }
          }

          // Dark timber horizontal sill, mid-band, and eave plate
          for (const [elA, elB] of [
            [0, 1.4],
            [6.4, 7.6],
            [wallH - 1.5, wallH],
          ]) {
            const pA0 = isoPt(u0, lvSide, elA);
            const pA1 = isoPt(u1, lvSide, elA);
            const pB1 = isoPt(u1, lvSide, elB);
            const pB0 = isoPt(u0, lvSide, elB);
            ctx.fillStyle = '#3D3730';
            ctx.beginPath();
            ctx.moveTo(pA0.x, pA0.y);
            ctx.lineTo(pA1.x, pA1.y);
            ctx.lineTo(pB1.x, pB1.y);
            ctx.lineTo(pB0.x, pB0.y);
            ctx.closePath();
            ctx.fill();
          }

          // Vertical timber posts dividing wall into 3 bays
          for (const frac of [0.02, 0.34, 0.66, 0.98]) {
            const luP = u0 + (u1 - u0) * frac;
            const pb = isoPt(luP, lvSide, 0);
            const pt = isoPt(luP, lvSide, wallH);
            ctx.strokeStyle = '#3D3730';
            ctx.lineWidth = Math.max(1.5, 2.2 * z);
            ctx.beginPath();
            ctx.moveTo(pb.x, pb.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.stroke();
          }

          // 3 tall narrow glowing windows in the bays
          for (const frac of [0.18, 0.5, 0.82]) {
            const luW = u0 + (u1 - u0) * frac;
            const wHalf = 0.045;
            const f0 = isoPt(luW - wHalf, lvSide, 3.4);
            const f1 = isoPt(luW + wHalf, lvSide, 3.4);
            const f2 = isoPt(luW + wHalf, lvSide, 10.6);
            const f3 = isoPt(luW - wHalf, lvSide, 10.6);
            ctx.fillStyle = '#2B2620';
            ctx.beginPath();
            ctx.moveTo(f0.x, f0.y);
            ctx.lineTo(f1.x, f1.y);
            ctx.lineTo(f2.x, f2.y);
            ctx.lineTo(f3.x, f3.y);
            ctx.closePath();
            ctx.fill();

            const g0 = isoPt(luW - wHalf * 0.6, lvSide, 4.2);
            const g1 = isoPt(luW + wHalf * 0.6, lvSide, 4.2);
            const g2 = isoPt(luW + wHalf * 0.6, lvSide, 9.8);
            const g3 = isoPt(luW - wHalf * 0.6, lvSide, 9.8);
            ctx.fillStyle = running ? '#E8C266' : '#574E3E';
            ctx.beginPath();
            ctx.moveTo(g0.x, g0.y);
            ctx.lineTo(g1.x, g1.y);
            ctx.lineTo(g2.x, g2.y);
            ctx.lineTo(g3.x, g3.y);
            ctx.closePath();
            ctx.fill();
          }

          // Crisp outer wall stroke
          ctx.strokeStyle = outline || 'rgba(18, 20, 24, 0.55)';
          ctx.lineWidth = outline ? Math.max(1.6, 2.0 * z) : Math.max(0.7, 0.9 * z);
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.lineTo(t0.x, t0.y);
          ctx.closePath();
          ctx.stroke();
        };

        const drawGableWall = (luEnd: number, hasDoorAndDiamond: boolean) => {
          const b0 = isoPt(luEnd, v0, 0);
          const b1 = isoPt(luEnd, v1, 0);
          const e1 = isoPt(luEnd, v1, wallH);
          const pk = isoPt(luEnd, vMid, wallH + peakH);
          const e0 = isoPt(luEnd, v0, wallH);
          const midX = (b0.x + b1.x) * 0.5;
          const isSunlit = midX < centerPt.x;

          // Pentagon gable face
          ctx.fillStyle = isSunlit ? '#914B28' : '#69341A';
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.lineTo(e1.x, e1.y);
          ctx.lineTo(pk.x, pk.y);
          ctx.lineTo(e0.x, e0.y);
          ctx.closePath();
          ctx.fill();

          // Vertical planks mathematically bounded to pentagon gable height (no clip needed)
          if (z >= 0.55 && showDetails) {
            const halfSpan = Math.max(0.001, (v1 - v0) * 0.5);
            ctx.strokeStyle = 'rgba(34, 15, 7, 0.38)';
            ctx.lineWidth = Math.max(0.6, 0.8 * z);
            ctx.beginPath();
            for (let i = 1; i < 10; i++) {
              const lvP = v0 + (v1 - v0) * (i / 10);
              const tSlope = Math.max(0, 1 - Math.abs(lvP - vMid) / halfSpan);
              const pb = isoPt(luEnd, lvP, 0);
              const pt = isoPt(luEnd, lvP, wallH + peakH * tSlope);
              ctx.moveTo(pb.x, pb.y);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();
          }

          // Timber framing: sill, tie beam, corner posts
          ctx.strokeStyle = '#3D3730';
          ctx.lineWidth = Math.max(1.5, 2.2 * z);
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.moveTo(e0.x, e0.y);
          ctx.lineTo(e1.x, e1.y);
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(e0.x, e0.y);
          ctx.moveTo(b1.x, b1.y);
          ctx.lineTo(e1.x, e1.y);
          ctx.stroke();

          if (hasDoorAndDiamond) {
            // Dark recessed doorway on the front-ish half (lv ∈ [0.24, 0.58])
            const d0 = isoPt(luEnd, 0.24, 0.4);
            const d1 = isoPt(luEnd, 0.58, 0.4);
            const d2 = isoPt(luEnd, 0.58, 9.6);
            const d3 = isoPt(luEnd, 0.24, 9.6);
            ctx.fillStyle = '#241B15';
            ctx.beginPath();
            ctx.moveTo(d0.x, d0.y);
            ctx.lineTo(d1.x, d1.y);
            ctx.lineTo(d2.x, d2.y);
            ctx.lineTo(d3.x, d3.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#3D3730';
            ctx.lineWidth = Math.max(1.3, 1.8 * z);
            ctx.stroke();

            // Tilted diamond window (◇) on the opposite half (lv = 0.04, elev = 7.2)
            const dwLv = 0.04;
            const dwEl = 7.2;
            const dmT = isoPt(luEnd, dwLv, dwEl + 3.0);
            const dmR = isoPt(luEnd, dwLv - 0.1, dwEl);
            const dmB = isoPt(luEnd, dwLv, dwEl - 3.0);
            const dmL = isoPt(luEnd, dwLv + 0.1, dwEl);
            ctx.fillStyle = '#2B2620';
            ctx.beginPath();
            ctx.moveTo(dmT.x, dmT.y);
            ctx.lineTo(dmR.x, dmR.y);
            ctx.lineTo(dmB.x, dmB.y);
            ctx.lineTo(dmL.x, dmL.y);
            ctx.closePath();
            ctx.fill();

            const igT = isoPt(luEnd, dwLv, dwEl + 1.9);
            const igR = isoPt(luEnd, dwLv - 0.065, dwEl);
            const igB = isoPt(luEnd, dwLv, dwEl - 1.9);
            const igL = isoPt(luEnd, dwLv + 0.065, dwEl);
            ctx.fillStyle = running ? '#EBC76A' : '#595040';
            ctx.beginPath();
            ctx.moveTo(igT.x, igT.y);
            ctx.lineTo(igR.x, igR.y);
            ctx.lineTo(igB.x, igB.y);
            ctx.lineTo(igL.x, igL.y);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#3D3730';
            ctx.lineWidth = Math.max(0.8, 1.0 * z);
            ctx.beginPath();
            ctx.moveTo(igT.x, igT.y);
            ctx.lineTo(igB.x, igB.y);
            ctx.moveTo(igL.x, igL.y);
            ctx.lineTo(igR.x, igR.y);
            ctx.stroke();
          }

          if (outline) {
            ctx.strokeStyle = outline;
            ctx.lineWidth = Math.max(1.6, 2.0 * z);
            ctx.beginPath();
            ctx.moveTo(b0.x, b0.y);
            ctx.lineTo(b1.x, b1.y);
            ctx.lineTo(e1.x, e1.y);
            ctx.lineTo(pk.x, pk.y);
            ctx.lineTo(e0.x, e0.y);
            ctx.closePath();
            ctx.stroke();
          }
        };

        // Render visible walls based on depth test
        if (isoPt(uMid, v0, 0).depth > centerDepth) drawLongWall(v0);
        if (isoPt(uMid, v1, 0).depth > centerDepth) drawLongWall(v1);
        if (isoPt(u0, vMid, 0).depth > centerDepth) drawGableWall(u0, false);
        if (isoPt(u1, vMid, 0).depth > centerDepth) drawGableWall(u1, true);

        // Dark slate-teal gable roof with standing-seam ribs & timber trim
        const rA = isoPt(u0 - 0.04, vMid, wallH + peakH);
        const rB = isoPt(u1 + 0.04, vMid, wallH + peakH);
        const e0A = isoPt(u0 - 0.04, v0 - 0.04, wallH - 0.6);
        const e0B = isoPt(u1 + 0.04, v0 - 0.04, wallH - 0.6);
        const e1A = isoPt(u0 - 0.04, v1 + 0.04, wallH - 0.6);
        const e1B = isoPt(u1 + 0.04, v1 + 0.04, wallH - 0.6);

        const drawRoofSlope = (eA: typeof rA, eB: typeof rB, lvEave: number, slopeCol: string) => {
          ctx.fillStyle = slopeCol;
          ctx.beginPath();
          ctx.moveTo(eA.x, eA.y);
          ctx.lineTo(eB.x, eB.y);
          ctx.lineTo(rB.x, rB.y);
          ctx.lineTo(rA.x, rA.y);
          ctx.closePath();
          ctx.fill();

          // Ribbed standing seams
          ctx.strokeStyle = '#4B6A78';
          ctx.lineWidth = Math.max(0.8, 1.1 * z);
          for (let i = 1; i <= 7; i++) {
            const frac = i / 8;
            const luR = u0 - 0.03 + (u1 - u0 + 0.06) * frac;
            const pE = isoPt(luR, lvEave, wallH - 0.6);
            const pR = isoPt(luR, vMid, wallH + peakH);
            ctx.beginPath();
            ctx.moveTo(pE.x, pE.y);
            ctx.lineTo(pR.x, pR.y);
            ctx.stroke();
          }

          // Dark timber eave & verge trim
          ctx.strokeStyle = '#3E3831';
          ctx.lineWidth = Math.max(1.5, 2.2 * z);
          ctx.beginPath();
          ctx.moveTo(eA.x, eA.y);
          ctx.lineTo(eB.x, eB.y);
          ctx.moveTo(eA.x, eA.y);
          ctx.lineTo(rA.x, rA.y);
          ctx.moveTo(eB.x, eB.y);
          ctx.lineTo(rB.x, rB.y);
          ctx.stroke();
        };

        const slope0Depth = isoPt(uMid, v0, wallH).depth;
        const slope1Depth = isoPt(uMid, v1, wallH).depth;
        if (slope0Depth < slope1Depth) {
          drawRoofSlope(e0A, e0B, v0 - 0.04, '#273B45');
          drawRoofSlope(e1A, e1B, v1 + 0.04, '#344C57');
        } else {
          drawRoofSlope(e1A, e1B, v1 + 0.04, '#273B45');
          drawRoofSlope(e0A, e0B, v0 - 0.04, '#344C57');
        }

        // Ridge timber beam
        ctx.strokeStyle = '#4A433B';
        ctx.lineWidth = Math.max(2.0, 2.8 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y);
        ctx.lineTo(rB.x, rB.y);
        ctx.stroke();

        // Dark recessed intake slot on roof where the log chute feeds in
        const in0 = isoPt(0.22, 0.0, wallH + 4.4);
        const in1 = isoPt(0.46, 0.0, wallH + 4.4);
        const in2 = isoPt(0.46, 0.24, wallH + 7.2);
        const in3 = isoPt(0.22, 0.24, wallH + 7.2);
        ctx.fillStyle = '#1E1B18';
        ctx.beginPath();
        ctx.moveTo(in0.x, in0.y);
        ctx.lineTo(in1.x, in1.y);
        ctx.lineTo(in2.x, in2.y);
        ctx.lineTo(in3.x, in3.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#3E3831';
        ctx.lineWidth = Math.max(1.0, 1.4 * z);
        ctx.stroke();
      };

      const drawClerestoryAndSawDrums = () => {
        // Raised clerestory monitor housing along roof ridge
        const cU0 = -0.54;
        const cU1 = 0.22;
        const cV0 = 0.04;
        const cV1 = 0.68;
        const cUMid = (cU0 + cU1) * 0.5;
        const cVMid = (cV0 + cV1) * 0.5;
        const cBase = wallH + 3.2;
        const cTop = 23.4;
        const cCenterDepth = isoPt(cUMid, cVMid, cBase).depth;
        const cCenterPt = isoPt(cUMid, cVMid, cBase);

        const drawClerestoryWall = (pA_u: number, pA_v: number, pB_u: number, pB_v: number) => {
          const bA = isoPt(pA_u, pA_v, cBase);
          const bB = isoPt(pB_u, pB_v, cBase);
          const tB = isoPt(pB_u, pB_v, cTop);
          const tA = isoPt(pA_u, pA_v, cTop);
          const isSun = (bA.x + bB.x) * 0.5 < cCenterPt.x;
          ctx.fillStyle = isSun ? '#A65D36' : '#784023';
          ctx.beginPath();
          ctx.moveTo(bA.x, bA.y);
          ctx.lineTo(bB.x, bB.y);
          ctx.lineTo(tB.x, tB.y);
          ctx.lineTo(tA.x, tA.y);
          ctx.closePath();
          ctx.fill();

          // Horizontal wooden cladding lines on clerestory
          ctx.strokeStyle = 'rgba(32, 16, 8, 0.38)';
          ctx.lineWidth = Math.max(0.6, 0.8 * z);
          for (const el of [cBase + 2.0, cBase + 4.1]) {
            const lA = isoPt(pA_u, pA_v, el);
            const lB = isoPt(pB_u, pB_v, el);
            ctx.beginPath();
            ctx.moveTo(lA.x, lA.y);
            ctx.lineTo(lB.x, lB.y);
            ctx.stroke();
          }

          ctx.strokeStyle = '#3B342D';
          ctx.lineWidth = Math.max(1.0, 1.3 * z);
          ctx.beginPath();
          ctx.moveTo(bA.x, bA.y);
          ctx.lineTo(bB.x, bB.y);
          ctx.lineTo(tB.x, tB.y);
          ctx.lineTo(tA.x, tA.y);
          ctx.closePath();
          ctx.stroke();
        };

        if (isoPt(cUMid, cV0, cBase).depth > cCenterDepth) drawClerestoryWall(cU0, cV0, cU1, cV0);
        if (isoPt(cUMid, cV1, cBase).depth > cCenterDepth) drawClerestoryWall(cU0, cV1, cU1, cV1);
        if (isoPt(cU0, cVMid, cBase).depth > cCenterDepth) drawClerestoryWall(cU0, cV0, cU0, cV1);
        if (isoPt(cU1, cVMid, cBase).depth > cCenterDepth) drawClerestoryWall(cU1, cV0, cU1, cV1);

        // Clerestory dark slate top deck
        const ct0 = isoPt(cU0, cV0, cTop);
        const ct1 = isoPt(cU1, cV0, cTop);
        const ct2 = isoPt(cU1, cV1, cTop);
        const ct3 = isoPt(cU0, cV1, cTop);
        ctx.fillStyle = '#314752';
        ctx.beginPath();
        ctx.moveTo(ct0.x, ct0.y);
        ctx.lineTo(ct1.x, ct1.y);
        ctx.lineTo(ct2.x, ct2.y);
        ctx.lineTo(ct3.x, ct3.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#3E3831';
        ctx.lineWidth = Math.max(1.2, 1.6 * z);
        ctx.stroke();

        // Twin parallel vertical circular saw-wheel drums rising out of the clerestory
        const drumLu = -0.16;
        const drumElev = cTop - 0.4;
        const pU0 = isoPt(drumLu, vMid, drumElev);
        const pU1 = isoPt(drumLu + 1, vMid, drumElev);
        const duX = pU1.x - pU0.x;
        const duY = pU1.y - pU0.y;
        const duLen = Math.hypot(duX, duY) || 1;
        const uDirX = duX / duLen;
        const uDirY = duY / duLen;
        const drumR = 14.5 * z;
        const spinAngle = animRunning ? timeSec * 2.4 : 0.15;

        const drumPt = (c: { x: number; y: number }, ang: number, rad: number) => ({
          x: c.x + Math.cos(ang) * uDirX * rad,
          y: c.y + Math.cos(ang) * uDirY * rad - Math.sin(ang) * rad,
        });

        const drawSawDrum = (drumLv: number, isFrontDrum: boolean) => {
          const halfT = 0.078;
          const pA = isoPt(drumLu, drumLv - halfT, drumElev);
          const pB = isoPt(drumLu, drumLv + halfT, drumElev);
          const cBack = pA.depth < pB.depth ? pA : pB;
          const cFront = pA.depth < pB.depth ? pB : pA;

          const steps = 20;
          // 1. Curved outer iron/slate shroud band
          const bandGrad = ctx.createLinearGradient(
            cFront.x - drumR,
            cFront.y - drumR,
            cFront.x + drumR,
            cFront.y
          );
          bandGrad.addColorStop(0, '#6B7278');
          bandGrad.addColorStop(0.5, '#4A5056');
          bandGrad.addColorStop(1, '#2D3238');
          ctx.fillStyle = bandGrad;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI;
            const pt = drumPt(cFront, ang, drumR);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          for (let i = steps; i >= 0; i--) {
            const ang = (i / steps) * Math.PI;
            const pt = drumPt(cBack, ang, drumR);
            ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#1E2226';
          ctx.lineWidth = Math.max(0.8, 1.0 * z);
          ctx.stroke();

          // Rim ribs across the shroud thickness
          ctx.strokeStyle = 'rgba(20, 24, 28, 0.42)';
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          for (let i = 1; i < 8; i++) {
            const ang = (i / 8) * Math.PI;
            const pf = drumPt(cFront, ang, drumR);
            const pb = drumPt(cBack, ang, drumR);
            ctx.beginPath();
            ctx.moveTo(pf.x, pf.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
          }

          // 2. Beveled outer rim ring on front circular face
          ctx.fillStyle = '#9E9689';
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const pt = drumPt(cFront, (i / steps) * Math.PI, drumR);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#2B2620';
          ctx.lineWidth = Math.max(0.8, 1.0 * z);
          ctx.stroke();

          // 3. Recessed timber plank face + spinning radial planks & iron hub
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const pt = drumPt(cFront, (i / steps) * Math.PI, drumR * 0.84);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
          ctx.fillStyle = '#7D7162';
          ctx.fill();
          ctx.clip();

          // Alternating shaded plank segments + rotating spokes
          for (let s = 0; s < 10; s++) {
            const a0 = spinAngle + (s / 10) * Math.PI * 2;
            const a1 = spinAngle + ((s + 0.5) / 10) * Math.PI * 2;
            const p1 = drumPt(cFront, a0, drumR * 0.9);
            const p2 = drumPt(cFront, a1, drumR * 0.9);
            ctx.fillStyle = s % 2 === 0 ? 'rgba(42, 34, 26, 0.24)' : 'rgba(180, 165, 145, 0.14)';
            ctx.beginPath();
            ctx.moveTo(cFront.x, cFront.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#383028';
            ctx.lineWidth = Math.max(0.8, 1.0 * z);
            ctx.beginPath();
            ctx.moveTo(cFront.x, cFront.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }

          // Inner iron band & center axle hub
          ctx.strokeStyle = '#403B36';
          ctx.lineWidth = Math.max(1.1, 1.4 * z);
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const pt = drumPt(cFront, (i / steps) * Math.PI, drumR * 0.48);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.stroke();
          ctx.restore();

          // Dark timber slot lip at base of drum
          const slotL = drumPt(cFront, Math.PI, drumR * 1.03);
          const slotR = drumPt(cFront, 0, drumR * 1.03);
          ctx.strokeStyle = '#2B251F';
          ctx.lineWidth = Math.max(1.4, 2.0 * z);
          ctx.beginPath();
          ctx.moveTo(slotL.x, slotL.y);
          ctx.lineTo(slotR.x, slotR.y);
          ctx.stroke();

          // 4. Curved slate-teal side guard hood on the rear-left arc of the front drum
          if (isFrontDrum) {
            const guardStart = Math.PI * 0.62;
            const guardEnd = Math.PI;
            ctx.fillStyle = '#344C57';
            ctx.beginPath();
            ctx.moveTo(cFront.x, cFront.y);
            for (let i = 0; i <= 8; i++) {
              const ang = guardStart + (guardEnd - guardStart) * (i / 8);
              const pt = drumPt(cFront, ang, drumR * 1.04);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#4B6A78';
            ctx.lineWidth = Math.max(0.8, 1.0 * z);
            for (let i = 1; i <= 2; i++) {
              const ang = guardStart + (guardEnd - guardStart) * (i / 3);
              const pt = drumPt(cFront, ang, drumR * 1.0);
              ctx.beginPath();
              ctx.moveTo(cFront.x, cFront.y);
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();
            }

            ctx.strokeStyle = '#2B3034';
            ctx.lineWidth = Math.max(1.2, 1.6 * z);
            ctx.beginPath();
            ctx.moveTo(cFront.x, cFront.y);
            for (let i = 0; i <= 8; i++) {
              const ang = guardStart + (guardEnd - guardStart) * (i / 8);
              const pt = drumPt(cFront, ang, drumR * 1.04);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
            ctx.stroke();

            // Center iron hub cap
            ctx.fillStyle = '#6B6257';
            ctx.strokeStyle = '#2B251F';
            ctx.lineWidth = Math.max(0.9, 1.1 * z);
            ctx.beginPath();
            ctx.arc(cFront.x, cFront.y - 1.2 * z, 2.8 * z, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        };

        const drums = [0.2, 0.52];
        drums.sort((a, b2) => isoPt(drumLu, a, drumElev).depth - isoPt(drumLu, b2, drumElev).depth);
        drawSawDrum(drums[0], false);
        drawSawDrum(drums[1], true);
      };

      drawYardAndApron();
      if (chuteBehindShed) {
        drawLogChuteAndTrestle();
        drawMillShedAndRoof();
        drawClerestoryAndSawDrums();
      } else {
        drawMillShedAndRoof();
        drawClerestoryAndSawDrums();
        drawLogChuteAndTrestle();
      }

      topLabelY = isoPt(-0.16, vMid, 23).y - 19 * z;
      break;
    }

    case 'furnace':
    case 'iron_smelter': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#383330', '#544D48');
      const isPrimitive = b.defId === 'furnace';

      // Kiln / Smelter Main Body
      const box = drawIsoBoxTextured(ctx, {
        cx: sx - 4 * z,
        cy: sy + 2 * z,
        wTiles: dispW * 0.68,
        hTiles: dispH * 0.68,
        heightPx: isPrimitive ? 14 : 17,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -24),
        texture: isPrimitive ? 'brick' : 'metal',
        outline,
      });

      if (isPrimitive) {
        // Heavy stone foundation trim and iron reinforcing straps
        ctx.strokeStyle = '#262220';
        ctx.lineWidth = Math.max(1, 1.8 * z);
        ctx.beginPath();
        ctx.moveTo(box.leftPt.x, box.leftPt.y + 4 * z);
        ctx.lineTo(box.botPt.x, box.botPt.y + 4 * z);
        ctx.lineTo(box.rightPt.x, box.rightPt.y + 4 * z);
        ctx.stroke();

        // Arched firebox with glowing orange-yellow hearth flame
        const fireX = box.botPt.x - 7 * z;
        const fireY = box.botPt.y + 4 * z;
        ctx.fillStyle = '#1A1412';
        ctx.beginPath();
        ctx.arc(fireX + 3.5 * z, fireY, 4 * z, Math.PI, 0);
        ctx.lineTo(fireX + 7.5 * z, fireY + 5 * z);
        ctx.lineTo(fireX - 0.5 * z, fireY + 5 * z);
        ctx.closePath();
        ctx.fill();

        if (showParticles) {
          const flamePulse = 0.75 + Math.sin(timeSec * 9) * 0.25;
          ctx.fillStyle = `rgba(255, 140, 40, ${flamePulse})`;
          ctx.beginPath();
          ctx.ellipse(fireX + 3.5 * z, fireY + 2.5 * z, 3 * z, 2.5 * z, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 230, 110, ${flamePulse})`;
          ctx.beginPath();
          ctx.arc(fireX + 3.5 * z, fireY + 3.2 * z, 1.5 * z, 0, Math.PI * 2);
          ctx.fill();
        }

        // Tapered stone chimney with smoke
        drawChimney(ctx, box.roofCenter.x - 2 * z, box.roofCenter.y - 2 * z, 5, 18, z, running, timeSec, b.x, '#3C3632');

        // Piles of coal & raw ore by the kiln door
        ctx.fillStyle = '#22252A';
        ctx.beginPath();
        ctx.arc(sx + 10 * z, sy + 6 * z, 3 * z, 0, Math.PI * 2);
        ctx.arc(sx + 13 * z, sy + 7 * z, 2.2 * z, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // High industrial blast cupola + cooling water pipes
        drawGableRoof(ctx, box, 7, z, '#383E46', def.color, true, false);
        drawIsoCylinder(ctx, sx + 10 * z, sy - 2 * z, 8, 4.5, 23, z, '#4F555E', '#6B737E', 5);

        // Molten metal runoff trough
        if (showParticles) {
          const molten = 0.8 + Math.sin(timeSec * 8) * 0.2;
          ctx.strokeStyle = `rgba(255, 110, 30, ${molten})`;
          ctx.lineWidth = Math.max(1.8, 2.5 * z);
          ctx.beginPath();
          ctx.moveTo(sx + 8 * z, sy + 6 * z);
          ctx.lineTo(sx + 16 * z, sy + 10 * z);
          ctx.stroke();
          ctx.fillStyle = `rgba(255, 210, 80, ${molten})`;
          ctx.fillRect(sx + 15 * z, sy + 8.5 * z, 3.5 * z, 3.5 * z);
        }

        // Twin exhaust chimneys puffing industrial smog
        drawChimney(ctx, box.roofCenter.x - 4 * z, box.roofCenter.y - 4 * z, 4.5, 18, z, running, timeSec, b.x, '#2A2E35');
        drawChimney(ctx, sx + 10 * z, sy - 26 * z, 3.5, 10, z, running, timeSec, b.x + 3, '#353B44');
      }

      topLabelY = sy - 40 * z;
      break;
    }

    case 'steel_furnace': {
      // 2x2 Integrated Blast-Furnace Steelworks:
      // concrete perimeter slab + dark slag yard, front-left blower house & 3 Cowper hot-blast stoves,
      // crushed metallic ore heap, twin lattice-framed blast furnace towers with skip hoists & downcomers,
      // central weathered corrugated gable hall with clerestory monitor, back-right louvered scrubber tower,
      // rotary kiln drum & twin towering tapered smokestacks, and front-right twin glowing molten steel troughs
      // spanned by an A-frame overhead gantry crane.
      drawPad(ctx, sx, sy, dispW, dispH, z, '#45484C', '#7F817B');

      // Raised concrete perimeter curb + dark asphalt/slag deck
      drawLocalBox(-0.98, -0.98, 0.98, 0.98, 0, 1.8, '#8B8D87', '#6E706A', '#555752', 'none', outline);
      drawLocalPoly(
        [
          isoPt(-0.93, -0.93, 1.85),
          isoPt(0.93, -0.93, 1.85),
          isoPt(0.93, 0.93, 1.85),
          isoPt(-0.93, 0.93, 1.85),
        ],
        '#393D42',
        'rgba(22, 24, 28, 0.45)',
        0.7
      );

      let minTopY = sy - 48 * z;
      const subParts: Array<{ depth: number; draw: () => void }> = [];

      const drawSteelTrussLine = (
        u0: number,
        v0: number,
        e0: number,
        u1: number,
        v1: number,
        e1: number,
        col: string,
        wPx = 1.0
      ) => {
        const a = isoPt(u0, v0, e0);
        const bPt = isoPt(u1, v1, e1);
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.7, wPx * z);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(bPt.x, bPt.y);
        ctx.stroke();
      };

      const drawSkipRamp = (
        su: number,
        sv: number,
        se: number,
        tu: number,
        tv: number,
        te: number,
        halfW = 0.045
      ) => {
        const du = tu - su;
        const dv = tv - sv;
        const len = Math.hypot(du, dv) || 1;
        const pu = (-dv / len) * halfW;
        const pv = (du / len) * halfW;
        const p0 = isoPt(su - pu, sv - pv, se);
        const p1 = isoPt(su + pu, sv + pv, se);
        const p2 = isoPt(tu + pu, tv + pv, te);
        const p3 = isoPt(tu - pu, tv - pv, te);
        drawLocalPoly([p0, p1, p2, p3], '#3C4148', '#1F2329', 0.8);

        // Truss side rails & bents
        drawSteelTrussLine(su - pu, sv - pv, se + 1.8, tu - pu, tv - pv, te + 1.8, '#8E949B', 0.9);
        drawSteelTrussLine(su + pu, sv + pv, se + 1.8, tu + pu, tv + pv, te + 1.8, '#6B7178', 0.9);
        if (showDetails && z >= 0.55) {
          for (const f of [0.25, 0.5, 0.75]) {
            const mu = su + du * f;
            const mv = sv + dv * f;
            const me = se + (te - se) * f;
            drawSteelTrussLine(mu - pu, mv - pv, me, mu - pu, mv - pv, 1.85, '#4A4F57', 0.8);
            drawSteelTrussLine(mu + pu, mv + pv, me, mu + pu, mv + pv, 1.85, '#3A3E45', 0.8);
          }
        }
      };

      const drawBlastTower = (cu: number, cv: number, deckElev: number, seedOff: number) => {
        const r = 0.14;
        const cPt = isoPt(cu, cv, 1.8);
        // Back lattice uprights
        const corners: Array<[number, number]> = (
          [
            [cu - r, cv - r],
            [cu + r, cv - r],
            [cu + r, cv + r],
            [cu - r, cv + r],
          ] as Array<[number, number]>
        ).sort((a, c) => isoPt(a[0], a[1]).depth - isoPt(c[0], c[1]).depth);

        // Back 2 corner uprights behind shaft
        for (let i = 0; i < 2; i++) {
          const [lu, lv] = corners[i];
          drawSteelTrussLine(lu, lv, 1.8, lu, lv, deckElev, '#3B4047', 1.15);
        }

        // Central refractory steel blast furnace shaft
        drawIsoCylinder(ctx, cPt.x, cPt.y, 6.2, 3.4, deckElev - 2, z, '#5B6066', '#464A50', 2.4);

        // Bustle pipe ring + horizontal lattice girts
        for (const gElev of [12, 22, 32]) {
          if (gElev >= deckElev - 2) continue;
          const g0 = isoPt(cu - r, cv - r, gElev);
          const g1 = isoPt(cu + r, cv - r, gElev);
          const g2 = isoPt(cu + r, cv + r, gElev);
          const g3 = isoPt(cu - r, cv + r, gElev);
          ctx.strokeStyle = '#686E75';
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          ctx.beginPath();
          ctx.moveTo(g0.x, g0.y);
          ctx.lineTo(g1.x, g1.y);
          ctx.lineTo(g2.x, g2.y);
          ctx.lineTo(g3.x, g3.y);
          ctx.closePath();
          ctx.stroke();
        }

        // Front 2 lattice uprights + X-bracing
        for (let i = 2; i < 4; i++) {
          const [lu, lv] = corners[i];
          drawSteelTrussLine(lu, lv, 1.8, lu, lv, deckElev, '#5A6068', 1.2);
        }
        if (showDetails && z >= 0.55) {
          const [f0u, f0v] = corners[2];
          const [f1u, f1v] = corners[3];
          drawSteelTrussLine(f0u, f0v, 10, f1u, f1v, 22, '#535961', 0.7);
          drawSteelTrussLine(f1u, f1v, 10, f0u, f0v, 22, '#535961', 0.7);
          drawSteelTrussLine(f0u, f0v, 22, f1u, f1v, 34, '#535961', 0.7);
          drawSteelTrussLine(f1u, f1v, 22, f0u, f0v, 34, '#535961', 0.7);
        }

        // Overhanging top charging platform deck & safety railing
        drawLocalBox(
          cu - r - 0.04,
          cv - r - 0.04,
          cu + r + 0.04,
          cv + r + 0.04,
          deckElev,
          1.6,
          '#7D838A',
          '#5C6168',
          '#44484E',
          'metal'
        );
        const railE = deckElev + 1.6;
        const rr = r + 0.04;
        const rCorners: Array<[number, number]> = [
          [cu - rr, cv - rr],
          [cu + rr, cv - rr],
          [cu + rr, cv + rr],
          [cu - rr, cv + rr],
        ];
        ctx.strokeStyle = '#9BA2AA';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        for (let i = 0; i < 4; i++) {
          const [au, av] = rCorners[i];
          const [bu, bv] = rCorners[(i + 1) % 4];
          const a0 = isoPt(au, av, railE);
          const a1 = isoPt(au, av, railE + 2.4);
          const b1 = isoPt(bu, bv, railE + 2.4);
          const b0 = isoPt(bu, bv, railE);
          ctx.beginPath();
          ctx.moveTo(a0.x, a0.y);
          ctx.lineTo(a1.x, a1.y);
          ctx.lineTo(b1.x, b1.y);
          ctx.lineTo(b0.x, b0.y);
          ctx.stroke();
        }

        // 3 Top bleeder / flare stacks on charging deck
        const vents: Array<[number, number, number]> = [
          [cu - 0.07, cv - 0.03, 7.5],
          [cu, cv - 0.07, 8.8],
          [cu + 0.07, cv + 0.02, 7.2],
        ];
        vents.sort((a, c) => isoPt(a[0], a[1]).depth - isoPt(c[0], c[1]).depth);
        for (let vi = 0; vi < vents.length; vi++) {
          const [vu, vv, vh] = vents[vi];
          const vb = isoPt(vu, vv, railE);
          const vt = isoPt(vu, vv, railE + vh);
          ctx.strokeStyle = '#4B5057';
          ctx.lineWidth = Math.max(1.2, 1.8 * z);
          ctx.beginPath();
          ctx.moveTo(vb.x, vb.y);
          ctx.lineTo(vt.x, vt.y);
          ctx.stroke();
          minTopY = Math.min(minTopY, vt.y);
          if (showParticles) {
            const puff = (timeSec * 0.95 + seedOff + vi * 0.33) % 1;
            ctx.fillStyle = `rgba(218, 222, 228, ${0.38 * (1 - puff)})`;
            ctx.beginPath();
            ctx.arc(vt.x + puff * 3 * z, vt.y - (2 + puff * 10) * z, (1.6 + puff * 2.8) * z, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Arched downcomer pipes curving off the tower crown
        drawLocalPipe(
          [
            [cu + 0.05, cv, deckElev + 1.2],
            [cu + 0.14, cv + 0.05, deckElev + 4.5],
            [cu + 0.22, cv + 0.14, deckElev - 5],
            [cu + 0.20, cv + 0.16, 15],
          ],
          2.2,
          '#6E747B',
          '#A4AAB2'
        );
        drawLocalPipe(
          [
            [cu - 0.05, cv + 0.04, deckElev + 0.8],
            [cu - 0.14, cv + 0.14, deckElev + 3.2],
            [cu - 0.18, cv + 0.24, 24],
          ],
          2.0,
          '#666C73',
          '#989EA6'
        );
      };

      // 1. Twin Lattice-Framed Blast Furnace Towers + Connecting Conveyor Bridge
      subParts.push({
        depth: isoPt(-0.02, -0.66).depth,
        draw: () => {
          drawBlastTower(-0.02, -0.66, 39, 0.2);
        },
      });
      subParts.push({
        depth: isoPt(-0.50, -0.24).depth,
        draw: () => {
          drawBlastTower(-0.50, -0.24, 41, 0.65);
          // Overhead diagonal transfer conveyor bridge linking Tower 1 -> Tower 2 / central hall
          drawSkipRamp(-0.36, -0.20, 29, -0.02, -0.52, 24, 0.036);
        },
      });

      // 2. Back-Right Sintering Scrubber Block + Jib Crane + Twin Towering Smokestacks + Headhouse + Rotary Kiln + Tapping Hood
      subParts.push({
        depth: isoPt(0.72, -0.52).depth,
        draw: () => {
          // Tall gridded olive-steel sintering scrubber block
          drawLocalBox(0.56, -0.68, 0.88, -0.36, 1.8, 27, '#646861', '#5D615B', '#444843', 'metal');
          if (showDetails && z >= 0.55) {
            // Horizontal louver grille bands on whichever facades face the camera
            const faceV = isoPt(0.72, -0.358).depth > isoPt(0.72, -0.682).depth ? -0.358 : -0.682;
            const faceU = isoPt(0.882, -0.52).depth > isoPt(0.558, -0.52).depth ? 0.882 : 0.558;
            for (const rowEl of [7, 11.5, 16, 20.5, 25]) {
              const a = isoPt(0.56, faceV, rowEl);
              const bPt = isoPt(0.88, faceV, rowEl);
              const cPt = isoPt(faceU, -0.68, rowEl);
              const dPt = isoPt(faceU, -0.36, rowEl);
              ctx.strokeStyle = 'rgba(26, 30, 34, 0.68)';
              ctx.lineWidth = Math.max(0.8, 1.2 * z);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(bPt.x, bPt.y);
              ctx.moveTo(cPt.x, cPt.y);
              ctx.lineTo(dPt.x, dPt.y);
              ctx.stroke();
            }
          }
          // Small cantilevered steel jib crane on right side
          drawSteelTrussLine(0.86, -0.44, 16, 1.03, -0.34, 21, '#686E75', 1.1);
          drawSteelTrussLine(0.86, -0.44, 23, 1.03, -0.34, 21, '#4C5158', 0.9);
          drawSteelTrussLine(0.95, -0.39, 1.85, 0.95, -0.39, 18.5, '#555B63', 1.2);
        },
      });

      // Twin tall tapered dark smokestacks at back-right
      const drawTallSmokestack = (su: number, sv: number, baseEl: number, hPx: number, seedOff: number) => {
        const pBase = isoPt(su, sv, baseEl);
        const pTop = isoPt(su, sv, baseEl + hPx);
        const rBot = 3.2 * z;
        const rTop = 1.8 * z;
        const grad = ctx.createLinearGradient(pBase.x - rBot, pBase.y, pBase.x + rBot, pBase.y);
        grad.addColorStop(0, '#5C5752');
        grad.addColorStop(0.38, '#7A746D');
        grad.addColorStop(0.78, '#413D3A');
        grad.addColorStop(1, '#2B2826');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pBase.x - rBot, pBase.y);
        ctx.lineTo(pTop.x - rTop, pTop.y);
        ctx.lineTo(pTop.x + rTop, pTop.y);
        ctx.lineTo(pBase.x + rBot, pBase.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(18, 20, 24, 0.6)';
        ctx.lineWidth = Math.max(0.7, 0.85 * z);
        ctx.stroke();

        // Top iron rim band
        ctx.fillStyle = '#262322';
        ctx.fillRect(pTop.x - rTop * 1.25, pTop.y - 1.2 * z, rTop * 2.5, 2.2 * z);
        minTopY = Math.min(minTopY, pTop.y - 3 * z);

        if (showParticles) {
          for (let p = 0; p < 2; p++) {
            const puff = (timeSec * 0.8 + seedOff + p * 0.5) % 1;
            ctx.fillStyle = `rgba(218, 222, 228, ${0.42 * (1 - puff)})`;
            ctx.beginPath();
            ctx.arc(
              pTop.x + (puff * 8 - 1) * z,
              pTop.y - (3 + puff * 18) * z,
              (2.5 + puff * 4.8) * z,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }
      };

      const stacks: Array<{ su: number; sv: number; h: number; s: number }> = [
        { su: 0.28, sv: -0.78, h: 61, s: 0.12 },
        { su: 0.48, sv: -0.76, h: 63, s: 0.58 },
      ];
      stacks.sort((a, c) => isoPt(a.su, a.sv).depth - isoPt(c.su, c.sv).depth);
      for (const st of stacks) {
        subParts.push({
          depth: isoPt(st.su, st.sv).depth,
          draw: () => {
            drawLocalBox(st.su - 0.08, st.sv - 0.08, st.su + 0.08, st.sv + 0.08, 1.8, 3.4, '#6A6963', '#52514C', '#3C3B38');
            drawTallSmokestack(st.su, st.sv, 5.2, st.h, st.s);
          },
        });
      }

      // Gable Headhouse + Ribbed Rotary Kiln Drum + Tapping Hood
      subParts.push({
        depth: isoPt(0.32, -0.30).depth,
        draw: () => {
          drawLocalBox(0.16, -0.44, 0.44, -0.18, 1.8, 14.5, '#686C70', '#707478', '#52565B', 'metal');
          drawLocalGable(0.15, -0.45, 0.45, -0.17, 16.3, 4.5, '#787A7C', '#61656A', true, '#8C5C42');
          // Rear conveyor ramp from right yard up to Tower 2
          drawSkipRamp(0.24, -0.22, 11, -0.02, -0.54, 34, 0.036);
        },
      });
      subParts.push({
        depth: isoPt(0.42, -0.06).depth,
        draw: () => {
          // Horizontal rotary kiln drum with steel riding rings
          drawLocalPipe(
            [
              [0.24, -0.10, 8.2],
              [0.58, -0.08, 8.2],
            ],
            6.5,
            '#686C70',
            '#9CA1A8'
          );
          for (const ru of [0.30, 0.42, 0.52]) {
            drawLocalPipe(
              [
                [ru, -0.10, 4.5],
                [ru, -0.10, 12.2],
              ],
              1.6,
              '#3D4249',
              '#7D838C'
            );
          }
          // Dark steel tapping shed hood above the upper casting troughs
          drawLocalBox(0.50, -0.16, 0.86, 0.14, 1.8, 11.5, '#4A4E54', '#383C42', '#2B2E33', 'metal');
          drawLocalBox(0.54, -0.12, 0.82, 0.10, 13.3, 2.2, '#5C6168', '#44484E', '#33363B');
        },
      });

      // 3. Central Weathered Corrugated Gable Furnace Hall + Clerestory Roof Monitor
      subParts.push({
        depth: isoPt(0.06, 0.20).depth,
        draw: () => {
          drawLocalBox(-0.18, -0.04, 0.28, 0.44, 1.8, 13.5, '#6B7075', '#767B80', '#565A60', 'metal');
          // Rust-weathered corrugated cornice & horizontal band
          drawLocalBox(-0.19, -0.05, 0.29, 0.45, 8.5, 1.2, '#7D533C', '#86583F', '#65412E');
          drawLocalGable(-0.19, -0.05, 0.29, 0.45, 15.3, 5.2, '#787B7D', '#62676D', false, '#8A5A42');
          // Clerestory roof monitor along ridge
          drawLocalBox(-0.07, 0.06, 0.17, 0.34, 18.8, 3.8, '#6B6E72', '#52565B', '#3E4247', 'metal');
          drawLocalGable(-0.08, 0.05, 0.18, 0.35, 22.6, 2.2, '#828485', '#686C72', false);
        },
      });

      // 4. Front-Left Crushed Iron Ore / Coal Heap + Inclined Skip Hoist Ramp
      subParts.push({
        depth: isoPt(-0.08, 0.68).depth,
        draw: () => {
          // Dark metallic ore mound on front-left slag apron
          const oreBase = [
            isoPt(-0.26, 0.78, 1.9),
            isoPt(0.04, 0.84, 1.9),
            isoPt(0.18, 0.66, 1.9),
            isoPt(-0.04, 0.52, 1.9),
            isoPt(-0.24, 0.60, 1.9),
          ];
          const orePeak = isoPt(-0.06, 0.68, 6.2);
          drawLocalPoly([oreBase[4], oreBase[0], orePeak], '#5C626B');
          drawLocalPoly([oreBase[0], oreBase[1], orePeak], '#4B5058');
          drawLocalPoly([oreBase[1], oreBase[2], orePeak], '#34383E');
          drawLocalPoly([oreBase[2], oreBase[3], orePeak], '#3E434A');
          drawLocalPoly([oreBase[3], oreBase[4], orePeak], '#68707A');
          if (showDetails && z >= 0.6) {
            ctx.fillStyle = '#9AA3AE';
            for (const [gu, gv, ge] of [
              [-0.12, 0.66, 4.4],
              [-0.04, 0.71, 5.2],
              [0.03, 0.64, 4.1],
              [-0.14, 0.72, 3.1],
            ] as Array<[number, number, number]>) {
              const gp = isoPt(gu, gv, ge);
              ctx.fillRect(gp.x - 0.8 * z, gp.y - 0.8 * z, 1.6 * z, 1.6 * z);
            }
          }
        },
      });

      // 5. Front-Left Blower Shed + 3 Domed Cowper Hot-Blast Stoves + Overhead Blast Ducts + Front Skip Ramp
      subParts.push({
        depth: isoPt(-0.62, 0.54).depth,
        draw: () => {
          // Low weathered corrugated blower shed along front-left edge
          drawLocalBox(-0.90, 0.30, -0.34, 0.84, 1.8, 7.6, '#7C7E7B', '#7B7973', '#5E5D59', 'metal');
          drawLocalGable(-0.91, 0.29, -0.33, 0.85, 9.4, 2.4, '#84847F', '#6B6A66', true, '#8E5B40');
          // Industrial door & dark vent windows on shed front when camera-facing
          if (showDetails && z >= 0.55 && isoPt(-0.62, 0.845).depth > isoPt(-0.62, 0.30).depth) {
            drawLocalPoly(
              [isoPt(-0.80, 0.845, 2.2), isoPt(-0.66, 0.845, 2.2), isoPt(-0.66, 0.845, 6.2), isoPt(-0.80, 0.845, 6.2)],
              '#2D3238'
            );
            drawLocalPoly(
              [isoPt(-0.56, 0.845, 3.6), isoPt(-0.42, 0.845, 3.6), isoPt(-0.42, 0.845, 6.4), isoPt(-0.56, 0.845, 6.4)],
              '#343A42'
            );
          }

          // 3 Cowper hot-blast stoves rising out of the shed roof, sorted back-to-front
          const stoves: Array<{ cu: number; cv: number; rustTint: number }> = [
            { cu: -0.78, cv: 0.36, rustTint: 0 },
            { cu: -0.62, cv: 0.50, rustTint: 1 },
            { cu: -0.46, cv: 0.64, rustTint: 2 },
          ];
          stoves.sort((a, c) => isoPt(a.cu, a.cv).depth - isoPt(c.cu, c.cv).depth);
          for (const st of stoves) {
            const sp = isoPt(st.cu, st.cv, 9.5);
            const bodyCol = st.rustTint === 2 ? '#8B796D' : st.rustTint === 1 ? '#7D7B78' : '#73777C';
            const topCol = st.rustTint === 2 ? '#A08B7B' : '#94989D';
            drawIsoCylinder(ctx, sp.x, sp.y, 4.8, 2.6, 17, z, bodyCol, topCol, 2.6);

            // Structural ring bands on each stove
            for (const f of [0.32, 0.68]) {
              ctx.strokeStyle = '#3B3F46';
              ctx.lineWidth = Math.max(0.8, 1.15 * z);
              ctx.beginPath();
              ctx.ellipse(sp.x, sp.y - 17 * f * z, 4.85 * z, 2.6 * z, 0, 0, Math.PI);
              ctx.stroke();
            }

            // Curved overhead hot-blast manifold duct feeding back into Blast Furnace Tower 1
            drawLocalPipe(
              [
                [st.cu, st.cv, 26.8],
                [st.cu + 0.04, st.cv - 0.14, 29.2],
                [-0.50, -0.18, 26.5],
              ],
              2.2,
              '#7C8086',
              '#ACB2BA'
            );
          }

          // Inclined skip-hoist conveyor ramp climbing from beside front stove up into Tower 1
          drawSkipRamp(-0.34, 0.72, 2.2, -0.46, -0.12, 34, 0.042);
        },
      });

      // 6. Front-Right Twin Parallel Molten Steel Casting Troughs & Front Caster Rollers
      const drawMoltenTrough = (uCenter: number) => {
        const halfW = 0.10;
        const vStart = 0.08;
        const vEnd = 0.80;
        // Outer steel trough walls flanking the glowing molten bed
        drawLocalBox(
          uCenter - halfW - 0.035,
          vStart,
          uCenter - halfW,
          vEnd,
          1.8,
          3.8,
          '#696F76',
          '#52575E',
          '#3C4046',
          'metal'
        );
        drawLocalBox(
          uCenter + halfW,
          vStart,
          uCenter + halfW + 0.035,
          vEnd,
          1.8,
          3.8,
          '#696F76',
          '#52575E',
          '#3C4046',
          'metal'
        );

        // Glowing molten steel channel inside trough
        const glowPulse = animRunning ? 0.85 + Math.sin(timeSec * 6.5 + uCenter * 5) * 0.15 : 0;
        const outerFill = running
          ? `rgba(255, ${Math.round(58 + glowPulse * 26)}, 24, 1)`
          : '#3E2824';
        drawLocalPoly(
          [
            isoPt(uCenter - halfW, vStart, 4.4),
            isoPt(uCenter + halfW, vStart, 4.4),
            isoPt(uCenter + halfW, vEnd, 4.4),
            isoPt(uCenter - halfW, vEnd, 4.4),
          ],
          outerFill
        );

        if (running) {
          drawLocalPoly(
            [
              isoPt(uCenter - halfW * 0.56, vStart + 0.02, 4.5),
              isoPt(uCenter + halfW * 0.56, vStart + 0.02, 4.5),
              isoPt(uCenter + halfW * 0.56, vEnd - 0.02, 4.5),
              isoPt(uCenter - halfW * 0.56, vEnd - 0.02, 4.5),
            ],
            `rgba(255, ${Math.round(158 + glowPulse * 48)}, 54, 0.92)`
          );
          if (animRunning && showDetails && z >= 0.65) {
            const flow = ((timeSec * 0.35 + uCenter) % 1) * 0.55;
            const sA = isoPt(uCenter, vStart + 0.06 + flow, 4.55);
            const sB = isoPt(uCenter, Math.min(vEnd - 0.03, vStart + 0.22 + flow), 4.55);
            ctx.strokeStyle = 'rgba(255, 240, 175, 0.85)';
            ctx.lineWidth = Math.max(1.0, 1.6 * z);
            ctx.beginPath();
            ctx.moveTo(sA.x, sA.y);
            ctx.lineTo(sB.x, sB.y);
            ctx.stroke();
          }
        }
      };

      // Inner & Outer casting beds sorted by isometric depth
      const troughs: number[] = [0.42, 0.72];
      troughs.sort((a, c) => isoPt(a, 0.45).depth - isoPt(c, 0.45).depth);
      for (const uTrough of troughs) {
        subParts.push({
          depth: isoPt(uTrough, 0.45).depth,
          draw: () => {
            drawMoltenTrough(uTrough);
          },
        });
      }

      // Front caster run-out machinery / roller tables at front end of troughs
      subParts.push({
        depth: isoPt(0.52, 0.84).depth,
        draw: () => {
          drawLocalBox(0.24, 0.74, 0.48, 0.90, 1.8, 5.2, '#787C7E', '#62666A', '#4B4F54', 'metal');
          drawLocalBox(0.56, 0.78, 0.82, 0.92, 1.8, 4.2, '#6A6E72', '#52565A', '#3D4145', 'metal');
          if (showDetails && z >= 0.6) {
            drawLocalBox(0.29, 0.78, 0.43, 0.86, 7.0, 2.4, '#8A8C86', '#6A6C67', '#50524E');
          }
        },
      });

      // 7. Overhead Steel Gantry Crane spanning transversely across BOTH molten troughs
      subParts.push({
        depth: isoPt(0.56, 0.46).depth + 0.22,
        draw: () => {
          const vCrane = 0.46;
          const uLegL = 0.24;
          const uLegR = 0.84;
          const girderElev = 17.5;

          // Ground crane rail beams & safety-yellow bogies
          drawLocalBox(uLegL - 0.04, 0.14, uLegL + 0.04, 0.84, 1.8, 1.2, '#757B82', '#4D5259', '#383C42');
          drawLocalBox(uLegR - 0.04, 0.14, uLegR + 0.04, 0.84, 1.8, 1.2, '#757B82', '#4D5259', '#383C42');
          drawLocalBox(uLegL - 0.045, vCrane - 0.07, uLegL + 0.045, vCrane + 0.07, 3.0, 2.2, '#D9A936', '#B88B24', '#8F6A18');
          drawLocalBox(uLegR - 0.045, vCrane - 0.07, uLegR + 0.045, vCrane + 0.07, 3.0, 2.2, '#D9A936', '#B88B24', '#8F6A18');

          // A-frame lattice legs rising from bogies to overhead girder
          for (const uLeg of [uLegL, uLegR]) {
            drawSteelTrussLine(uLeg, vCrane - 0.06, 5.2, uLeg, vCrane - 0.02, girderElev, '#525860', 1.25);
            drawSteelTrussLine(uLeg, vCrane + 0.06, 5.2, uLeg, vCrane + 0.02, girderElev, '#6B717A', 1.25);
            drawSteelTrussLine(uLeg, vCrane - 0.04, 11, uLeg, vCrane + 0.04, 11, '#4C525A', 0.9);
            if (showDetails && z >= 0.55) {
              drawSteelTrussLine(uLeg, vCrane - 0.05, 5.5, uLeg, vCrane + 0.03, girderElev, '#444A52', 0.75);
              drawSteelTrussLine(uLeg, vCrane + 0.05, 5.5, uLeg, vCrane - 0.03, girderElev, '#444A52', 0.75);
            }
          }

          // Overhanging steel lattice crane bridge girder
          drawLocalBox(0.14, vCrane - 0.035, 0.92, vCrane + 0.035, girderElev, 2.8, '#7A8087', '#5E646B', '#454A50', 'metal');
          if (showDetails && z >= 0.55) {
            for (let t = 0; t < 6; t++) {
              const ua = 0.16 + t * 0.12;
              const ub = ua + 0.12;
              drawSteelTrussLine(ua, vCrane + 0.036, girderElev, ub, vCrane + 0.036, girderElev + 2.8, '#2C3036', 0.7);
            }
          }

          // Central winch trolley & dangling ladle hook over the molten steel channels
          const trolleyShift = animRunning ? Math.sin(timeSec * 1.1) * 0.14 : 0;
          const uTrolley = 0.56 + trolleyShift;
          drawLocalBox(uTrolley - 0.06, vCrane - 0.055, uTrolley + 0.06, vCrane + 0.055, girderElev + 1.6, 2.6, '#878D94', '#636970', '#4A4F55');
          drawSteelTrussLine(uTrolley, vCrane, girderElev, uTrolley, vCrane, 10.5, '#2A2E33', 1.0);
          const hookPt = isoPt(uTrolley, vCrane, 10.0);
          ctx.fillStyle = '#3B4047';
          ctx.fillRect(hookPt.x - 1.8 * z, hookPt.y - 1.5 * z, 3.6 * z, 2.8 * z);
        },
      });

      subParts.sort((a, c) => a.depth - c.depth);
      for (const part of subParts) part.draw();

      topLabelY = minTopY - 4 * z;
      break;
    }

    case 'brickworks':
    case 'glass_factory': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5E534C', '#827369');
      const box = drawIsoBoxTextured(ctx, {
        cx: sx - 4 * z,
        cy: sy + 1 * z,
        wTiles: dispW * 0.68,
        hTiles: dispH * 0.72,
        heightPx: 14,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -20),
        texture: b.defId === 'glass_factory' ? 'glass' : 'brick',
        outline,
      });
      drawGableRoof(ctx, box, 8, z, def.roofColor, def.color, true);
      // Beehive brick kiln beside hall
      drawIsoCylinder(
        ctx,
        sx + 10 * z,
        sy + 2 * z,
        7.5,
        4,
        11,
        z,
        b.defId === 'glass_factory' ? '#58788C' : '#9C4B38',
        '#B55C45',
        7
      );
      drawChimney(ctx, sx + 8 * z, sy - 14 * z, 3.5, 10, z, running, timeSec, b.y);
      topLabelY = box.topPt.y - 12 * z;
      break;
    }

    case 'oil_refinery': {
      // 3x2 Industrial Oil Refinery: asphalt yard + concrete slab, brick boiler hall with 4 banded smokestacks,
      // 3 distillation towers with yellow-railed catwalks & silver overhead piping, illuminated loading deck,
      // and 3 cylindrical white storage tanks with red-and-white collar bands.
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4B4D52', '#7C7E84');

      const ruScale = def.width * 0.5;
      const rvScale = def.height * 0.5;
      const refPt = (ru: number, rv: number, elevPx = 0) => isoPt(ru * ruScale, rv * rvScale, elevPx);

      const drawRefBox = (
        ru0: number,
        rv0: number,
        ru1: number,
        rv1: number,
        baseElev: number,
        hPx: number,
        topCol: string,
        leftCol: string,
        rightCol: string,
        tex: WallTexture = 'none',
        boxOutline?: string
      ) =>
        drawLocalBox(
          ru0 * ruScale,
          rv0 * rvScale,
          ru1 * ruScale,
          rv1 * rvScale,
          baseElev,
          hPx,
          topCol,
          leftCol,
          rightCol,
          tex,
          boxOutline
        );

      const drawRefPipe = (
        pts: Array<[number, number, number]>,
        widthPx: number,
        col: string,
        hiCol?: string
      ) => {
        if (pts.length < 2) return;
        const sPts = pts.map(([ru, rv, el]) => refPt(ru, rv, el));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#181C22';
        ctx.lineWidth = Math.max(1.6, (widthPx + 1.2) * z);
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        for (let i = 1; i < sPts.length; i++) ctx.lineTo(sPts[i].x, sPts[i].y);
        ctx.stroke();

        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.0, widthPx * z);
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        for (let i = 1; i < sPts.length; i++) ctx.lineTo(sPts[i].x, sPts[i].y);
        ctx.stroke();

        if (hiCol && z >= 0.6) {
          ctx.strokeStyle = hiCol;
          ctx.lineWidth = Math.max(0.6, widthPx * 0.34 * z);
          ctx.beginPath();
          ctx.moveTo(sPts[0].x, sPts[0].y - 0.5 * z);
          for (let i = 1; i < sPts.length; i++) ctx.lineTo(sPts[i].x, sPts[i].y - 0.5 * z);
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
      };

      // Inner concrete foundation slab inside asphalt apron
      drawRefBox(-0.92, -0.90, 0.92, 0.90, 0, 1.6, '#878175', '#6E695F', '#565249', 'stone', outline);

      // Subtle dashed yard stripes on asphalt perimeter
      if (z >= 0.55) {
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 224, 228, 0.35)';
        ctx.lineWidth = Math.max(0.8, 1.0 * z);
        ctx.setLineDash([3 * z, 3 * z]);
        const pA = refPt(-0.98, 0.98, 0.3);
        const pB = refPt(0.98, 0.98, 0.3);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      let minTopY = sy - 38 * z;

      // Helper: Yellow safety railing loop around a rectangular deck
      const drawYellowRailing = (ru0: number, rv0: number, ru1: number, rv1: number, elev: number, railH = 3.2) => {
        const corners: Array<[number, number]> = [
          [ru0, rv0],
          [ru1, rv0],
          [ru1, rv1],
          [ru0, rv1],
        ];
        ctx.strokeStyle = '#DFC04B';
        ctx.lineWidth = Math.max(0.8, 1.15 * z);
        for (let i = 0; i < 4; i++) {
          const [aU, aV] = corners[i];
          const [bU, bV] = corners[(i + 1) % 4];
          const p0 = refPt(aU, aV, elev);
          const p1 = refPt(bU, bV, elev);
          const t0 = refPt(aU, aV, elev + railH);
          const t1 = refPt(bU, bV, elev + railH);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(t0.x, t0.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      };

      // Helper: Banded tapered smokestack
      const drawBandedChimney = (ru: number, rv: number, baseElev: number, hPx: number, seedOff: number) => {
        const pBase = refPt(ru, rv, baseElev);
        const pTop = refPt(ru, rv, baseElev + hPx);
        const rBot = 3.5 * z;
        const rTop = 2.1 * z;
        const totalH = pBase.y - pTop.y;

        // Tapered shaft gradient
        const grad = ctx.createLinearGradient(pBase.x - rBot, pBase.y, pBase.x + rBot, pBase.y);
        grad.addColorStop(0, '#968E83');
        grad.addColorStop(0.4, '#B5ADA1');
        grad.addColorStop(0.75, '#6B645B');
        grad.addColorStop(1, '#47423C');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pBase.x - rBot, pBase.y);
        ctx.lineTo(pTop.x - rTop, pTop.y);
        ctx.lineTo(pTop.x + rTop, pTop.y);
        ctx.lineTo(pBase.x + rBot, pBase.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 22, 26, 0.55)';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.stroke();

        // Base plinth collar
        ctx.fillStyle = '#4A433D';
        ctx.fillRect(pBase.x - rBot * 1.12, pBase.y - 3 * z, rBot * 2.24, 3 * z);

        // 3 dark charcoal bands along tapered stack
        for (const frac of [0.28, 0.52, 0.76]) {
          const yBand = pBase.y - totalH * frac;
          const rBand = rBot + (rTop - rBot) * frac;
          const bandH = Math.max(1.8, 2.8 * z);
          ctx.fillStyle = '#3B3632';
          ctx.fillRect(pBase.x - rBand * 1.03, yBand - bandH * 0.5, rBand * 2.06, bandH);
        }

        // Flared iron top lip
        ctx.fillStyle = '#2B2826';
        ctx.fillRect(pTop.x - rTop * 1.3, pTop.y - 1.5 * z, rTop * 2.6, 2.4 * z);

        // Smoke puffs when running
        if (showParticles) {
          for (let p = 0; p < 2; p++) {
            const puff = (timeSec * 0.85 + seedOff + p * 0.5) % 1;
            ctx.fillStyle = `rgba(225, 228, 232, ${0.46 * (1 - puff)})`;
            ctx.beginPath();
            ctx.arc(
              pTop.x + (puff * 9 - 1.5) * z,
              pTop.y - (3 + puff * 18) * z,
              (2.8 + puff * 5.2) * z,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }

        minTopY = Math.min(minTopY, pTop.y - 6 * z);
      };

      // Sub-assemblies sorted back-to-front by isometric depth so all 4 rotations render cleanly
      const subParts: Array<{ depth: number; draw: () => void }> = [];

      // 1. Main Brick Boiler / Cracking Hall + 4 Banded Smokestacks
      subParts.push({
        depth: refPt(-0.30, -0.50).depth,
        draw: () => {
          drawRefBox(-0.88, -0.85, 0.30, -0.14, 1.6, 17, '#585C61', '#7A4F42', '#5A382E', 'brick');
          // Red-brown fascia cornice stripe along hall rim
          drawRefBox(-0.90, -0.87, 0.32, -0.12, 17.2, 2.2, '#62666B', '#9E3E33', '#7A2E25', 'metal');
          // Stepped roof penthouse for the 4 chimneys
          drawRefBox(-0.80, -0.78, 0.24, -0.34, 19.4, 3.8, '#4D5157', '#5E636A', '#43474D', 'metal');

          // Small side door & window panels on front/left of boiler hall
          const winPt = refPt(-0.56, -0.135, 11.5);
          ctx.fillStyle = '#263038';
          ctx.fillRect(winPt.x - 3.5 * z, winPt.y - 2.5 * z, 7 * z, 5 * z);
          ctx.strokeStyle = '#9BA6AF';
          ctx.lineWidth = Math.max(0.6, 0.8 * z);
          ctx.strokeRect(winPt.x - 3.5 * z, winPt.y - 2.5 * z, 7 * z, 5 * z);

          const doorPt = refPt(-0.78, -0.135, 6.5);
          ctx.fillStyle = '#B8BEC4';
          ctx.fillRect(doorPt.x - 2.4 * z, doorPt.y - 4 * z, 4.8 * z, 6.5 * z);
          ctx.fillStyle = '#2A3038';
          ctx.fillRect(doorPt.x - 1.6 * z, doorPt.y - 3.2 * z, 3.2 * z, 5.2 * z);

          // 4 Tall Banded Smokestacks sorted back-to-front
          const stacks: Array<{ ru: number; rv: number; h: number; s: number }> = [
            { ru: -0.66, rv: -0.58, h: 33, s: 0.1 },
            { ru: -0.38, rv: -0.58, h: 34, s: 0.35 },
            { ru: -0.10, rv: -0.58, h: 33, s: 0.6 },
            { ru: 0.16, rv: -0.58, h: 34, s: 0.85 },
          ];
          stacks.sort((a, c) => refPt(a.ru, a.rv).depth - refPt(c.ru, c.rv).depth);
          for (const st of stacks) {
            drawBandedChimney(st.ru, st.rv, 23.2, st.h, st.s);
          }
        },
      });

      // 2. Three Distillation Columns with Multi-Tier Catwalks, Yellow Railings & Overhead Silver Pipes
      const towers: Array<{ ru: number; rv: number; h: number; pipeRu: number; pipeRv: number }> = [
        { ru: -0.44, rv: 0.10, h: 33, pipeRu: -0.44, pipeRv: -0.16 },
        { ru: 0.02, rv: 0.06, h: 36, pipeRu: 0.02, pipeRv: -0.16 },
        { ru: 0.48, rv: -0.22, h: 29, pipeRu: 0.28, pipeRv: -0.38 },
      ];
      for (const tw of towers) {
        subParts.push({
          depth: refPt(tw.ru, tw.rv).depth,
          draw: () => {
            // Overhead silver insulated pipe bending from column into boiler hall
            drawRefPipe(
              [
                [tw.ru, tw.rv, tw.h - 4],
                [tw.pipeRu, tw.pipeRv, tw.h - 4],
                [tw.pipeRu, tw.pipeRv, 18],
              ],
              2.2,
              '#B8C0C8',
              '#E5E9EC'
            );

            // Concrete plinth + tall steel distillation column
            const tp = refPt(tw.ru, tw.rv, 1.6);
            drawIsoCylinder(ctx, tp.x, tp.y, 4.3, 2.35, tw.h, z, '#7D868F', '#A8B1BA', 2.4);

            // Dark structural collar bands on column
            for (const f of [0.35, 0.7]) {
              ctx.strokeStyle = '#383E46';
              ctx.lineWidth = Math.max(1.0, 1.3 * z);
              ctx.beginPath();
              ctx.ellipse(tp.x, tp.y - tw.h * f * z, 4.35 * z, 2.35 * z, 0, 0, Math.PI);
              ctx.stroke();
            }

            // Two catwalk grating tiers with yellow safety guardrails
            for (const tierElev of [12.5, 22.5]) {
              if (tierElev > tw.h - 5) continue;
              drawRefBox(
                tw.ru - 0.16,
                tw.rv - 0.16,
                tw.ru + 0.16,
                tw.rv + 0.16,
                tierElev,
                1.4,
                '#959EA8',
                '#646D75',
                '#4B5259',
                'metal'
              );
              drawYellowRailing(tw.ru - 0.16, tw.rv - 0.16, tw.ru + 0.16, tw.rv + 0.16, tierElev + 1.4, 2.8);
            }

            // Small vertical flare/vent spire on top
            ctx.strokeStyle = '#505760';
            ctx.lineWidth = Math.max(1.1, 1.5 * z);
            ctx.beginPath();
            ctx.moveTo(tp.x, tp.y - (tw.h + 2) * z);
            ctx.lineTo(tp.x, tp.y - (tw.h + 7) * z);
            ctx.stroke();
            minTopY = Math.min(minTopY, tp.y - (tw.h + 8) * z);
          },
        });
      }

      // 3. Connecting Bronze/Rust Header Manifold Pipe behind the storage tanks
      subParts.push({
        depth: refPt(0.18, 0.25).depth,
        draw: () => {
          drawRefPipe(
            [
              [-0.44, 0.20, 4.8],
              [0.62, 0.14, 4.8],
              [0.74, 0.26, 3.2],
            ],
            2.6,
            '#8C6843',
            '#B88B5D'
          );
        },
      });

      // 4. Front-Left Illuminated Steel Loading Platform, Stairs, Curved Intake Pipe & Oil Drums
      subParts.push({
        depth: refPt(-0.64, 0.50).depth,
        draw: () => {
          // Support legs & warm yellow-lit loading deck
          drawRefBox(-0.82, 0.26, -0.44, 0.74, 1.6, 5.2, '#4A5058', '#383D44', '#292D32', 'metal');
          drawRefBox(-0.84, 0.24, -0.42, 0.76, 6.2, 1.4, '#ECE2A4', '#C4B368', '#96874A', 'metal');
          drawYellowRailing(-0.84, 0.24, -0.42, 0.76, 7.6, 3.0);

          // Stair stringers descending toward front edge
          const stTopL = refPt(-0.78, 0.76, 7.2);
          const stBotL = refPt(-0.78, 0.92, 1.6);
          const stTopR = refPt(-0.62, 0.76, 7.2);
          const stBotR = refPt(-0.62, 0.92, 1.6);
          ctx.strokeStyle = '#3B4148';
          ctx.lineWidth = Math.max(1.2, 1.6 * z);
          ctx.beginPath();
          ctx.moveTo(stTopL.x, stTopL.y);
          ctx.lineTo(stBotL.x, stBotL.y);
          ctx.moveTo(stTopR.x, stTopR.y);
          ctx.lineTo(stBotR.x, stBotR.y);
          ctx.stroke();

          // Thick curved grey intake pipe beside platform
          drawRefPipe(
            [
              [-0.42, 0.54, 6.8],
              [-0.36, 0.72, 6.0],
              [-0.34, 0.76, 2.0],
            ],
            3.0,
            '#8F979E',
            '#CFD5DC'
          );

          // Clustered dark steel oil barrels on left corner of yard
          for (const [du, dv, col] of [
            [-0.86, 0.08, '#5E645D'],
            [-0.80, 0.14, '#736853'],
            [-0.88, 0.16, '#4F5550'],
          ] as Array<[number, number, string]>) {
            const dp = refPt(du, dv, 1.6);
            drawIsoCylinder(ctx, dp.x, dp.y, 1.8, 1.0, 4.2, z, col, shadeHex(col, 18), 0);
          }
        },
      });

      // 5. Three Large Cylindrical White Storage Tanks with Red-and-White Hazard Collar Bands
      const tanks: Array<{ ru: number; rv: number }> = [
        { ru: -0.10, rv: 0.58 },
        { ru: 0.34, rv: 0.48 },
        { ru: 0.74, rv: 0.30 },
      ];
      for (const tk of tanks) {
        subParts.push({
          depth: refPt(tk.ru, tk.rv).depth,
          draw: () => {
            const tp = refPt(tk.ru, tk.rv, 1.6);
            const tRx = 8.8;
            const tRy = 4.8;
            const tH = 15.5;

            // Concrete plinth base ring
            drawIsoCylinder(ctx, tp.x, tp.y, tRx + 1.0, tRy + 0.55, 1.5, z, '#736F66', '#949084', 0);
            // Off-white cylindrical steel tank body + domed weathered roof
            const basePtY = tp.y - 1.5 * z;
            drawIsoCylinder(ctx, tp.x, basePtY, tRx, tRy, tH, z, '#D7D8D2', '#B7B8B0', 1.3);

            // Red-and-white checkered/segmented hazard collar band below roof rim
            const bandY = basePtY - (tH - 2.3) * z;
            const rxZ = tRx * z;
            const ryZ = tRy * z;
            ctx.strokeStyle = '#BA2B24';
            ctx.lineWidth = Math.max(1.8, 2.6 * z);
            ctx.beginPath();
            ctx.ellipse(tp.x, bandY, rxZ * 0.99, ryZ * 0.99, 0, 0, Math.PI);
            ctx.stroke();

            if (z >= 0.55 && showDetails) {
              ctx.strokeStyle = '#ECECE8';
              ctx.lineWidth = Math.max(0.8, 1.2 * z);
              for (let a = 0.25; a < Math.PI - 0.15; a += 0.45) {
                const tx = tp.x + Math.cos(a) * rxZ * 0.98;
                const ty = bandY + Math.sin(a) * ryZ * 0.98;
                ctx.beginPath();
                ctx.moveTo(tx, ty - 1.1 * z);
                ctx.lineTo(tx, ty + 1.1 * z);
                ctx.stroke();
              }
            }

            // Vertical access ladder & discharge riser on tank front
            const ladX = tp.x + rxZ * 0.28;
            const ladTopY = basePtY - tH * z + ryZ * 0.85;
            const ladBotY = basePtY + ryZ * 0.85;
            ctx.strokeStyle = '#6D757D';
            ctx.lineWidth = Math.max(0.8, 1.1 * z);
            ctx.beginPath();
            ctx.moveTo(ladX - 1.2 * z, ladTopY);
            ctx.lineTo(ladX - 1.2 * z, ladBotY);
            ctx.moveTo(ladX + 1.2 * z, ladTopY);
            ctx.lineTo(ladX + 1.2 * z, ladBotY);
            ctx.stroke();

            // Small oil drum nestled at tank foot
            const drumPt = refPt(tk.ru + 0.14, tk.rv + 0.22, 1.6);
            drawIsoCylinder(ctx, drumPt.x, drumPt.y, 1.6, 0.9, 3.8, z, '#725B47', '#947860', 0);
          },
        });
      }

      // Draw all sub-assemblies back-to-front
      subParts.sort((a, c) => a.depth - c.depth);
      for (const sp of subParts) {
        sp.draw();
      }

      topLabelY = minTopY - 6 * z;
      break;
    }

    // --- AGRICULTURE ---
    case 'wheat_farm':
    case 'vegetable_farm':
    case 'large_automated_farm': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5E4B32', '#7D6646');
      // Ploughed crop rows across the field
      const cropCol = b.defId === 'vegetable_farm' ? '#589C46' : '#D9AE48';
      ctx.strokeStyle = cropCol;
      ctx.lineWidth = Math.max(1.5, 2.4 * z);
      for (let r = -2; r <= 2; r++) {
        const ox = r * 7 * z;
        const oy = r * 3.5 * z;
        ctx.beginPath();
        ctx.moveTo(sx - 18 * z + ox, sy + oy);
        ctx.lineTo(sx + 8 * z + ox, sy - 13 * z + oy);
        ctx.stroke();
      }
      // Corner timber barn
      const barn = drawIsoBoxTextured(ctx, {
        cx: sx - 12 * z,
        cy: sy - 8 * z,
        wTiles: 0.8,
        hTiles: 0.75,
        heightPx: 11,
        z,
        topCol: '#A8523E',
        leftCol: '#8A4232',
        rightCol: '#693124',
        texture: 'wood',
        outline,
      });
      drawGableRoof(ctx, barn, 7, z, '#B85A44', '#8A4232', true);
      if (b.defId === 'large_automated_farm') {
        drawIsoCylinder(ctx, sx + 14 * z, sy - 10 * z, 6, 3.2, 20, z, '#9BA4AD', '#CFD6DE', 5);
      }
      topLabelY = barn.topPt.y - 10 * z;
      break;
    }

    case 'fruit_orchard': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4E733B', '#6A9450');
      // Neat grid of 3D shaded fruit trees sorted back-to-front by screen Y
      const treePts = [
        [4, -10],
        [-12, -4],
        [12, -2],
        [-4, 4],
      ];
      for (const [tx, ty] of treePts) {
        const px = sx + tx * z;
        const py = sy + ty * z;
        // Ground contact shadow
        ctx.fillStyle = 'rgba(12, 22, 12, 0.26)';
        ctx.beginPath();
        ctx.ellipse(px + 2.4 * z, py + 1.4 * z, 6.8 * z, 3.2 * z, 0.15, 0, Math.PI * 2);
        ctx.fill();
        // Tapered 3D trunk
        ctx.fillStyle = '#3F2818';
        ctx.beginPath();
        ctx.moveTo(px - 1.8 * z, py + 0.8 * z);
        ctx.lineTo(px - 1.0 * z, py - 6.5 * z);
        ctx.lineTo(px + 1.0 * z, py - 6.5 * z);
        ctx.lineTo(px + 1.8 * z, py + 0.8 * z);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6B482E';
        ctx.fillRect(px - 1.0 * z, py - 6.5 * z, 0.9 * z, 7 * z);
        // 3D multi-lobe apple tree crown
        ctx.fillStyle = '#255228';
        ctx.beginPath();
        ctx.ellipse(px + 1.8 * z, py - 9.4 * z, 5.6 * z, 4.8 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3B783D';
        ctx.beginPath();
        ctx.ellipse(px - 0.5 * z, py - 10.6 * z, 5.8 * z, 5.0 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#58A152';
        ctx.beginPath();
        ctx.ellipse(px - 1.8 * z, py - 12.2 * z, 3.8 * z, 3.0 * z, -0.2, 0, Math.PI * 2);
        ctx.fill();
        // Ripe red apples with subtle shine
        ctx.fillStyle = '#D94B43';
        ctx.beginPath();
        ctx.arc(px - 2.4 * z, py - 11.2 * z, 1.3 * z, 0, Math.PI * 2);
        ctx.arc(px + 2.3 * z, py - 9.2 * z, 1.3 * z, 0, Math.PI * 2);
        ctx.arc(px + 0.2 * z, py - 13.0 * z, 1.2 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      topLabelY = sy - 22 * z;
      break;
    }

    case 'livestock_farm': {
      // 2x2 Open Fenced Livestock Pasture (no barn building): lush grazing meadow, split-rail wooden fence,
      // water trough, hay bale, and animated cows & sheep wandering and grazing inside
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5B7D3E', outline || '#786246');

      // Subtle organic pasture grass & trodden earth patches
      const patchA = isoPt(0.18, 0.42, 0);
      ctx.fillStyle = 'rgba(112, 92, 62, 0.36)';
      ctx.beginPath();
      ctx.ellipse(patchA.x, patchA.y, 12 * z, 6 * z, 0.2, 0, Math.PI * 2);
      ctx.fill();

      const patchB = isoPt(-0.35, -0.15, 0);
      ctx.fillStyle = 'rgba(72, 108, 46, 0.45)';
      ctx.beginPath();
      ctx.ellipse(patchB.x, patchB.y, 15 * z, 7.5 * z, -0.15, 0, Math.PI * 2);
      ctx.fill();

      const pastureItems: Array<{ depth: number; draw: () => void }> = [];
      const fenceBound = 0.86;
      const stepsPerSide = 4;

      // Helper to queue a wooden fence post & rail span sorted cleanly by depth
      const queuePost = (u: number, v: number, tall = false) => {
        const ptB = isoPt(u, v, 0);
        const h = tall ? 7.2 : 5.4;
        pastureItems.push({
          depth: ptB.depth + 0.01,
          draw: () => {
            const ptT = isoPt(u, v, h);
            ctx.strokeStyle = '#332214';
            ctx.lineWidth = Math.max(1.8, 2.8 * z);
            ctx.beginPath();
            ctx.moveTo(ptB.x, ptB.y);
            ctx.lineTo(ptT.x, ptT.y);
            ctx.stroke();

            ctx.strokeStyle = '#7D5836';
            ctx.lineWidth = Math.max(1.1, 1.8 * z);
            ctx.beginPath();
            ctx.moveTo(ptB.x, ptB.y);
            ctx.lineTo(ptT.x, ptT.y);
            ctx.stroke();

            ctx.fillStyle = '#A67B50';
            ctx.beginPath();
            ctx.arc(ptT.x, ptT.y, Math.max(0.8, 1.1 * z), 0, Math.PI * 2);
            ctx.fill();
          },
        });
      };

      const queueRail = (u0: number, v0: number, u1: number, v1: number, isGate = false) => {
        const mid = isoPt((u0 + u1) * 0.5, (v0 + v1) * 0.5, 0);
        pastureItems.push({
          depth: mid.depth,
          draw: () => {
            for (const railElev of isGate ? [2.0, 3.6, 5.1] : [2.1, 4.1]) {
              const a = isoPt(u0, v0, railElev);
              const bPt = isoPt(u1, v1, railElev);
              ctx.strokeStyle = '#332214';
              ctx.lineWidth = Math.max(1.4, 2.0 * z);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(bPt.x, bPt.y);
              ctx.stroke();

              ctx.strokeStyle = isGate ? '#B38552' : '#8F6740';
              ctx.lineWidth = Math.max(0.9, 1.3 * z);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(bPt.x, bPt.y);
              ctx.stroke();
            }
          },
        });
      };

      // Build 4-sided perimeter split-rail fence + front pasture gate
      for (let s = 0; s < stepsPerSide; s++) {
        const t0 = -fenceBound + (s / stepsPerSide) * (fenceBound * 2);
        const t1 = -fenceBound + ((s + 1) / stepsPerSide) * (fenceBound * 2);
        // North side (v = -fenceBound)
        queuePost(t0, -fenceBound);
        queueRail(t0, -fenceBound, t1, -fenceBound);
        // East side (u = +fenceBound)
        queuePost(fenceBound, t0);
        queueRail(fenceBound, t0, fenceBound, t1);
        // South side (v = +fenceBound), with hinged wooden gate on span s === 1
        queuePost(-t0, fenceBound, s === 2 || s === 3);
        queueRail(-t0, fenceBound, -t1, fenceBound, s === 2);
        // West side (u = -fenceBound)
        queuePost(-fenceBound, -t0);
        queueRail(-fenceBound, -t0, -fenceBound, -t1);
      }

      // Small wooden water trough & golden hay bale inside pasture
      pastureItems.push({
        depth: isoPt(-0.46, -0.52, 0).depth,
        draw: () => {
          drawLocalBox(-0.66, -0.62, -0.26, -0.42, 0, 2.6, '#6CA9CC', '#6E4C30', '#4F3521', 'wood');
        },
      });
      pastureItems.push({
        depth: isoPt(0.5, -0.52, 0).depth,
        draw: () => {
          drawLocalBox(0.36, -0.64, 0.64, -0.4, 0, 3.2, '#E6BF60', '#C4993B', '#9C7628');
        },
      });

      // Animated wandering & grazing livestock (cows + sheep)
      const wanderActive = fx.showAmbientAnimations;
      const wanderT = wanderActive ? timeSec : 0;
      const seedBase = b.x * 1.73 + b.y * 2.41;

      const animalConfigs = [
        { kind: 'cow' as const, coat: '#F4F1EA', patch: '#38302B', speed: 0.34, phase: 0.0, scale: 1.0 },
        { kind: 'cow' as const, coat: '#8F5835', patch: '#F0EAE0', speed: 0.28, phase: 1.9, scale: 0.96 },
        { kind: 'sheep' as const, coat: '#F5F3EC', patch: '#363230', speed: 0.39, phase: 3.5, scale: 0.88 },
        { kind: 'cow' as const, coat: '#D9A76C', patch: '#6B4226', speed: 0.25, phase: 4.8, scale: 0.92 },
        { kind: 'sheep' as const, coat: '#EAE6DC', patch: '#2E2B29', speed: 0.36, phase: 5.7, scale: 0.84 },
      ];

      const samplePos = (idx: number, speed: number, phase: number, tVal: number): [number, number] => {
        const base = tVal * (running ? speed * 1.15 : speed * 0.85) + seedBase + phase;
        // Continuous smooth speed modulation (slows down smoothly during grazing without teleporting)
        const tt = base - 0.78 * Math.sin(base * 0.9 + idx);
        const u = Math.sin(tt) * 0.42 + Math.cos(tt * 0.63 + idx * 1.3) * 0.18;
        const v = Math.sin(tt * 0.78 + idx * 1.7) * 0.4 + Math.cos(tt * 0.49 + phase) * 0.16;
        return [u, v];
      };

      for (let i = 0; i < animalConfigs.length; i++) {
        const ac = animalConfigs[i];
        const basePhase = wanderT * (running ? ac.speed * 1.15 : ac.speed * 0.85) + seedBase + ac.phase;
        const grazeSignal = Math.cos(basePhase * 0.9 + i);
        const grazeFactor = Math.max(0, Math.min(1, (grazeSignal - 0.35) / 0.55));
        const [au, av] = samplePos(i, ac.speed, ac.phase, wanderT);
        const [nu, nv] = samplePos(i, ac.speed, ac.phase, wanderT + 0.08);

        const pt = isoPt(au, av, 0);
        const nextPt = isoPt(nu, nv, 0);
        const facingRight = nextPt.x >= pt.x;
        const dirSign = facingRight ? 1 : -1;
        const walkAmp = 1 - grazeFactor * 0.85;
        const walkPhase = wanderActive ? Math.sin(wanderT * 9.5 + i * 2.1) * walkAmp : 0;
        const headDip = (grazeFactor * 1.85 + Math.abs(walkPhase) * 0.3) * z;
        const s = ac.scale * z;

        pastureItems.push({
          depth: pt.depth,
          draw: () => {
            const ax = pt.x;
            const ay = pt.y;

            // Ground shadow
            ctx.fillStyle = 'rgba(18, 28, 12, 0.32)';
            ctx.beginPath();
            ctx.ellipse(ax, ay + 0.8 * s, 4.4 * s, 2.1 * s, 0, 0, Math.PI * 2);
            ctx.fill();

            if (ac.kind === 'cow') {
              // 4 legs with walking stride
              const stride = walkPhase * 1.1 * s;
              ctx.strokeStyle = '#3B2D22';
              ctx.lineWidth = Math.max(0.8, 1.05 * s);
              ctx.beginPath();
              ctx.moveTo(ax - 2.2 * s, ay - 2.0 * s);
              ctx.lineTo(ax - 2.2 * s - stride, ay + 0.6 * s);
              ctx.moveTo(ax - 0.8 * s, ay - 2.0 * s);
              ctx.lineTo(ax - 0.8 * s + stride, ay + 0.8 * s);
              ctx.moveTo(ax + 1.2 * s, ay - 2.0 * s);
              ctx.lineTo(ax + 1.2 * s - stride, ay + 0.8 * s);
              ctx.moveTo(ax + 2.4 * s, ay - 2.0 * s);
              ctx.lineTo(ax + 2.4 * s + stride, ay + 0.6 * s);
              ctx.stroke();

              // Body (rounded 3D torso)
              ctx.fillStyle = ac.coat;
              ctx.strokeStyle = '#2B221B';
              ctx.lineWidth = Math.max(0.6, 0.75 * s);
              ctx.beginPath();
              ctx.ellipse(ax, ay - 3.3 * s, 3.8 * s, 2.2 * s, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Cow coat spot
              ctx.fillStyle = ac.patch;
              ctx.beginPath();
              ctx.ellipse(ax - dirSign * 0.8 * s, ay - 3.5 * s, 1.5 * s, 1.05 * s, 0.25 * dirSign, 0, Math.PI * 2);
              ctx.fill();

              // Head & muzzle facing walking direction (dips down when grazing)
              const hx = ax + dirSign * 3.8 * s;
              const hy = ay - 4.2 * s + headDip;
              ctx.fillStyle = ac.coat;
              ctx.beginPath();
              ctx.ellipse(hx, hy, 1.55 * s, 1.3 * s, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Pink snout & tiny ears
              ctx.fillStyle = '#E6A8A0';
              ctx.beginPath();
              ctx.ellipse(hx + dirSign * 0.9 * s, hy + 0.4 * s, 0.8 * s, 0.55 * s, 0, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Fluffy sheep legs
              const stride = walkPhase * 0.85 * s;
              ctx.strokeStyle = '#2E2B29';
              ctx.lineWidth = Math.max(0.7, 0.9 * s);
              ctx.beginPath();
              ctx.moveTo(ax - 1.5 * s, ay - 1.8 * s);
              ctx.lineTo(ax - 1.5 * s - stride, ay + 0.5 * s);
              ctx.moveTo(ax + 1.5 * s, ay - 1.8 * s);
              ctx.lineTo(ax + 1.5 * s + stride, ay + 0.5 * s);
              ctx.stroke();

              // Fluffy wool body
              ctx.fillStyle = ac.coat;
              ctx.strokeStyle = '#5E5B54';
              ctx.lineWidth = Math.max(0.55, 0.7 * s);
              ctx.beginPath();
              ctx.ellipse(ax, ay - 2.9 * s, 3.0 * s, 2.0 * s, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              // Wool highlight puff
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.ellipse(ax - 0.5 * s, ay - 3.6 * s, 1.7 * s, 1.0 * s, 0, 0, Math.PI * 2);
              ctx.fill();

              // Dark sheep head
              const hx = ax + dirSign * 2.7 * s;
              const hy = ay - 3.3 * s + headDip;
              ctx.fillStyle = ac.patch;
              ctx.beginPath();
              ctx.ellipse(hx, hy, 1.2 * s, 1.05 * s, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          },
        });
      }

      pastureItems.sort((a, c) => a.depth - c.depth);
      for (const item of pastureItems) {
        item.draw();
      }

      topLabelY = sy - 20 * z;
      break;
    }

    case 'dairy_farm': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#5B7842', '#826A4E');
      const barn = drawIsoBoxTextured(ctx, {
        cx: sx - 8 * z,
        cy: sy - 6 * z,
        wTiles: 0.95,
        hTiles: 0.85,
        heightPx: 13,
        z,
        topCol: '#C7C1B5',
        leftCol: '#8C857A',
        rightCol: '#6B655C',
        texture: 'wood',
        outline,
      });
      drawGableRoof(ctx, barn, 8, z, '#8F4938', '#C7C1B5', true);
      // Grazing cows/livestock dots in pasture
      for (const [cxOff, cyOff] of [
        [10, 4],
        [16, -2],
        [4, 8],
      ]) {
        ctx.fillStyle = '#F4F1EA';
        ctx.fillRect(sx + cxOff * z, sy + cyOff * z, 4 * z, 2.8 * z);
      }
      topLabelY = barn.topPt.y - 10 * z;
      break;
    }

    case 'mill': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#584C3C', '#786852');
      // Octagonal dressed-stone windmill tower with tapered profile
      drawIsoCylinder(ctx, sx, sy + 3 * z, 12, 6.5, 26, z, '#C4B9A5', '#7A5438', 9);

      // Wooden observation gallery & balcony ring
      ctx.strokeStyle = '#4A3220';
      ctx.lineWidth = Math.max(1.2, 1.8 * z);
      ctx.beginPath();
      ctx.ellipse(sx, sy - 14 * z, 13 * z, 7 * z, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Conical cap roof with iron weather vane
      ctx.fillStyle = '#6E482C';
      ctx.beginPath();
      ctx.moveTo(sx - 9 * z, sy - 17 * z);
      ctx.lineTo(sx, sy - 28 * z);
      ctx.lineTo(sx + 9 * z, sy - 17 * z);
      ctx.closePath();
      ctx.fill();

      // Spinning 4-blade canvas sails with wooden lattice framing
      ctx.save();
      ctx.translate(sx, sy - 20 * z);
      ctx.rotate(animRunning ? timeSec * 1.8 : 0.4);
      // Central iron axle hub
      ctx.fillStyle = '#261F1A';
      ctx.beginPath();
      ctx.arc(0, 0, 3 * z, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        // Spar
        ctx.strokeStyle = '#4D321D';
        ctx.lineWidth = Math.max(1.4, 2.2 * z);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -18 * z);
        ctx.stroke();

        // Canvas sail sheet
        ctx.fillStyle = 'rgba(244, 241, 234, 0.88)';
        ctx.fillRect(1.0 * z, -17 * z, 4.5 * z, 13 * z);

        // Lattice cross ribs
        ctx.strokeStyle = 'rgba(60, 40, 24, 0.65)';
        ctx.lineWidth = Math.max(0.6, 0.9 * z);
        for (let r = 0; r < 4; r++) {
          const ry = -16 * z + r * 3.5 * z;
          ctx.beginPath();
          ctx.moveTo(1.0 * z, ry);
          ctx.lineTo(5.5 * z, ry);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Sacks of grain / flour on wooden pallet outside
      ctx.fillStyle = '#E6DCB8';
      ctx.beginPath();
      ctx.ellipse(sx + 9 * z, sy + 7 * z, 3 * z, 2 * z, 0, 0, Math.PI * 2);
      ctx.ellipse(sx + 12 * z, sy + 8 * z, 2.5 * z, 1.8 * z, 0, 0, Math.PI * 2);
      ctx.fill();

      topLabelY = sy - 42 * z;
      break;
    }

    case 'bakery': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#584C3C', '#786852');
      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.78,
        hTiles: dispH * 0.78,
        heightPx: 16,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -22),
        texture: 'brick',
        outline,
      });
      // Warm terracotta gable roof
      drawGableRoof(ctx, box, 8.5, z, '#A6543D', def.color, true);

      // Outdoor curved brick bread oven attached to side wall
      const ovenX = box.rightPt.x - 2 * z;
      const ovenY = box.rightPt.y + 2 * z;
      ctx.fillStyle = '#7A4535';
      ctx.beginPath();
      ctx.arc(ovenX, ovenY - 2 * z, 5 * z, Math.PI, 0);
      ctx.lineTo(ovenX + 5 * z, ovenY + 3 * z);
      ctx.lineTo(ovenX - 5 * z, ovenY + 3 * z);
      ctx.closePath();
      ctx.fill();

      // Glowing oven opening with bread loaves
      if (showParticles) {
        const ovenGlow = 0.7 + Math.sin(timeSec * 7) * 0.3;
        ctx.fillStyle = `rgba(255, 140, 40, ${ovenGlow})`;
        ctx.fillRect(ovenX - 2.5 * z, ovenY - 1 * z, 5 * z, 3 * z);
      }

      // Stone chimney with rising bakery smoke
      drawChimney(ctx, box.roofCenter.x + 3 * z, box.roofCenter.y - 3 * z, 4, 13, z, running, timeSec, b.x, '#4A4036');

      // Lit bakery shop windows
      drawWindowRow(ctx, box.leftPt.x, box.leftPt.y, box.botPt.x, box.botPt.y, 2, 5, 4, 4, z, true);

      // Wooden flour crates by the door
      ctx.fillStyle = '#6E482C';
      ctx.fillRect(box.botPt.x - 8 * z, box.botPt.y + 4 * z, 4 * z, 3.5 * z);

      topLabelY = box.topPt.y - 12 * z;
      break;
    }

    case 'greenhouse': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4E6E4A', '#73827A');
      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.84,
        hTiles: dispH * 0.84,
        heightPx: 14,
        z,
        topCol: '#9FD0DE',
        leftCol: '#699DAE',
        rightCol: '#527E8C',
        texture: 'glass',
        outline,
      });
      drawGableRoof(ctx, box, 8, z, '#B6E0EB', '#7CAEC0', true, false);
      topLabelY = box.topPt.y - 10 * z;
      break;
    }

    // --- RESIDENTIAL ---
    case 'small_house':
    case 'medium_house':
    case 'large_house': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4B593C', '#695846');
      const isSmall = b.defId === 'small_house';
      const isLarge = b.defId === 'large_house';
      const hPx = isLarge ? 19 : isSmall ? 13 : 15;

      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.72,
        hTiles: dispH * 0.72,
        heightPx: hPx,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -18),
        texture: isSmall ? 'wood' : 'brick',
        outline,
      });

      // Pitched shingle / slate roof
      drawGableRoof(ctx, box, isSmall ? 8.5 : 10, z, def.roofColor, def.color, true);

      // Cobblestone chimney with cozy wood smoke
      drawChimney(ctx, box.roofCenter.x + (isSmall ? 2 : 4) * z, box.roofCenter.y - 3 * z, 3.2, 9, z, true, timeSec, b.x);

      // Warm glowing evening windows
      drawWindowRow(ctx, box.leftPt.x, box.leftPt.y, box.botPt.x, box.botPt.y, 2, 4, 3.5, 4, z, true);
      drawWindowRow(ctx, box.botPt.x, box.botPt.y, box.rightPt.x, box.rightPt.y, 2, 4, 3.5, 4, z, true);

      // Small wooden front entrance step & flower planter box
      ctx.fillStyle = '#6E482C';
      ctx.fillRect(box.botPt.x - 2 * z, box.botPt.y + 4 * z, 4 * z, 2 * z);
      if (isSmall) {
        ctx.fillStyle = '#86B88A';
        ctx.fillRect(box.botPt.x - 7 * z, box.botPt.y + 1 * z, 3 * z, 1.5 * z);
      }

      topLabelY = box.topPt.y - 12 * z;
      break;
    }

    case 'apartment_building': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#444B53', '#68727E');
      const isAdvanced = false;
      const floors = 7;
      const hPx = 60;

      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.78,
        hTiles: dispH * 0.78,
        heightPx: hPx,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -22),
        texture: isAdvanced ? 'glass' : 'brick',
        outline,
      });

      // Rooftop industrial wooden water tank on timber stilts
      const tankX = box.roofCenter.x - 2 * z;
      const tankY = box.roofCenter.y - 4 * z;
      // Stilt legs
      ctx.strokeStyle = '#281E16';
      ctx.lineWidth = Math.max(0.8, 1.2 * z);
      ctx.beginPath();
      ctx.moveTo(tankX - 4 * z, tankY + 4 * z);
      ctx.lineTo(tankX - 4 * z, tankY + 1 * z);
      ctx.moveTo(tankX + 4 * z, tankY + 4 * z);
      ctx.lineTo(tankX + 4 * z, tankY + 1 * z);
      ctx.stroke();
      // Wooden vat cylinder
      drawIsoCylinder(ctx, tankX, tankY - 1 * z, 6, 3.2, 9, z, '#8C6747', '#5C4028', 4);

      // Multi-story warm apartment windows (7 floors)
      for (let f = 0; f < floors; f++) {
        drawWindowRow(ctx, box.leftPt.x, box.leftPt.y, box.botPt.x, box.botPt.y, 3, 4 + f * 7, 3.5, 4, z, true);
        drawWindowRow(ctx, box.botPt.x, box.botPt.y, box.rightPt.x, box.rightPt.y, 3, 4 + f * 7, 3.5, 4, z, true);
      }

      // Exterior iron fire escape ladder on left side wall
      ctx.strokeStyle = 'rgba(20, 24, 30, 0.75)';
      ctx.lineWidth = Math.max(0.8, 1.1 * z);
      ctx.beginPath();
      ctx.moveTo(box.leftPt.x + 3 * z, box.leftPt.y + 4 * z);
      ctx.lineTo(box.leftPt.x + 3 * z, box.leftPt.y + hPx * z - 2 * z);
      ctx.moveTo(box.leftPt.x + 6 * z, box.leftPt.y + 4 * z);
      ctx.lineTo(box.leftPt.x + 6 * z, box.leftPt.y + hPx * z - 2 * z);
      for (let r = 0; r < 13; r++) {
        const ry = box.leftPt.y + 6 * z + r * 4 * z;
        ctx.moveTo(box.leftPt.x + 3 * z, ry);
        ctx.lineTo(box.leftPt.x + 6 * z, ry);
      }
      ctx.stroke();

      topLabelY = box.topPt.y - 18 * z;
      break;
    }

    // --- COMMERCIAL ---
    case 'market': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#7D705F', '#9C8D79');
      // Colorful market stalls
      const stalls: [number, number, string][] = [
        [-10, -4, '#C45A45'],
        [8, -8, '#D49B38'],
        [-6, 6, '#4D7EA8'],
        [10, 4, '#5E9154'],
      ];
      for (const [ox, oy, col] of stalls) {
        const st = drawIsoBoxTextured(ctx, {
          cx: sx + ox * z,
          cy: sy + oy * z,
          wTiles: 0.65,
          hTiles: 0.55,
          heightPx: 7,
          z,
          topCol: col,
          leftCol: '#8C7052',
          rightCol: '#69533C',
          texture: 'wood',
          noShadow: true,
        });
        drawGableRoof(ctx, st, 4, z, col, '#E8E2D5', true, false);
      }
      topLabelY = sy - 20 * z;
      break;
    }

    // --- INFRASTRUCTURE ---
    case 'coal_power_plant': {
      // 2x2 Coal-Fired Power Plant:
      // twin tall concrete boiler towers with 3 dark horizontal structural bands, curved roof vents & exterior stairwell shafts,
      // low slate-blue side annex wing, skybridge & vertical rusted flue ducts, 4 courtyard cylindrical silos with copper pipes,
      // ribbed precipitator with zig-zag stairs & white curved pipe, tall pale concrete turbine hall, and towering tapered smokestack.
      drawPad(ctx, sx, sy, dispW, dispH, z, '#45484C', '#7A7B75');

      // Concrete base plinth across utility yard
      drawLocalBox(-0.96, -0.78, 0.88, 0.78, 0, 2.0, '#8A8982', '#6C6B66', '#52524E', 'none', outline);

      let minTopY = sy - 50 * z;
      const subParts: Array<{ depth: number; draw: () => void }> = [];

      const drawBoilerTower = (
        u0: number,
        v0: number,
        u1: number,
        v1: number,
        towerH: number
      ) => {
        // Main concrete tower body with horizontal precast courses
        drawLocalBox(u0, v0, u1, v1, 2.0, towerH, '#CFCBC2', '#BFBCAF', '#9C9A8F', 'stone');

        // 3 Dark horizontal structural slate-grey bands wrapping the tower
        for (const bandFrac of [0.28, 0.62, 0.93]) {
          drawLocalBox(
            u0 - 0.008,
            v0 - 0.008,
            u1 + 0.008,
            v1 + 0.008,
            2.0 + towerH * bandFrac,
            2.1,
            '#545A62',
            '#454A51',
            '#34383E'
          );
        }

        // Flat dark tar roof inside pale parapet trim
        drawLocalPoly(
          [
            isoPt(u0 + 0.03, v0 + 0.03, 2.0 + towerH + 0.2),
            isoPt(u1 - 0.03, v0 + 0.03, 2.0 + towerH + 0.2),
            isoPt(u1 - 0.03, v1 - 0.03, 2.0 + towerH + 0.2),
            isoPt(u0 + 0.03, v1 - 0.03, 2.0 + towerH + 0.2),
          ],
          '#4B4D4B',
          'rgba(22, 24, 28, 0.45)',
          0.7
        );

        // Curved galvanized rooftop exhaust hood
        const uMid = (u0 + u1) * 0.5;
        const vMid = (v0 + v1) * 0.5;
        drawLocalBox(uMid - 0.08, vMid - 0.06, uMid + 0.08, vMid + 0.06, 2.2 + towerH, 2.8, '#A9AEB3', '#878C92', '#686D73', 'metal');
        drawLocalPipe(
          [
            [uMid - 0.06, vMid, 4.8 + towerH],
            [uMid + 0.06, vMid, 4.8 + towerH],
          ],
          3.4,
          '#9BA0A6',
          '#C4C8CD'
        );

        // Protruding exterior stairwell/elevator shaft on the -u corner, slightly taller than roof
        const su0 = u0 - 0.07;
        const su1 = u0 + 0.05;
        const sv0 = v1 - 0.14;
        const sv1 = v1 - 0.01;
        drawLocalBox(su0, sv0, su1, sv1, 2.0, towerH + 3.2, '#C7C3B9', '#B2AFA6', '#8E8B83', 'stone');

        // Small doorway near tower base on camera-facing front wall
        if (showDetails && z >= 0.6 && isoPt(uMid, v1 + 0.01).depth > isoPt(uMid, v0 - 0.01).depth) {
          drawLocalPoly(
            [
              isoPt(uMid - 0.06, v1 + 0.01, 2.0),
              isoPt(uMid - 0.01, v1 + 0.01, 2.0),
              isoPt(uMid - 0.01, v1 + 0.01, 5.2),
              isoPt(uMid - 0.06, v1 + 0.01, 5.2),
            ],
            '#2B3036'
          );
        }

        minTopY = Math.min(minTopY, isoPt(su0, sv0, 2.0 + towerH + 3.5).y);
      };

      // 1. Low Slate-Blue Left Annex Wing
      subParts.push({
        depth: isoPt(-0.76, 0.42).depth,
        draw: () => {
          drawLocalBox(-0.96, 0.14, -0.58, 0.68, 2.0, 14.5, '#595E63', '#6E7D8E', '#53606E', 'metal');
          // Dark roof pad inside parapet + tiny twin rooftop vents
          drawLocalPoly(
            [
              isoPt(-0.93, 0.17, 16.65),
              isoPt(-0.61, 0.17, 16.65),
              isoPt(-0.61, 0.65, 16.65),
              isoPt(-0.93, 0.65, 16.65),
            ],
            '#494D50'
          );
          if (showDetails && z >= 0.55) {
            drawLocalBox(-0.82, 0.40, -0.74, 0.48, 16.65, 1.3, '#B7BCC2', '#8B9198', '#6D7379');
          }
        },
      });

      // 2. Rear Boiler Tower + Skybridge + Vertical Flue Duct
      subParts.push({
        depth: isoPt(-0.34, -0.44).depth,
        draw: () => {
          drawBoilerTower(-0.58, -0.70, -0.10, -0.18, 37);
          // Vertical rusted flue duct on courtyard (+u) wall of Rear Tower
          drawLocalBox(-0.10, -0.46, 0.02, -0.32, 4.0, 21.0, '#A58E80', '#927B6E', '#735F54', 'brick');
          // Enclosed skybridge connector linking Rear & Front Boiler Towers
          drawLocalBox(-0.42, -0.18, -0.22, 0.08, 13.0, 4.8, '#7A818A', '#5E656E', '#484E56', 'metal');
        },
      });

      // 3. Front Boiler Tower + Front Vertical Rusted Flue Duct
      subParts.push({
        depth: isoPt(-0.34, 0.34).depth,
        draw: () => {
          drawBoilerTower(-0.58, 0.08, -0.10, 0.60, 38.5);
          // Vertical rusted flue duct descending down courtyard wall
          drawLocalBox(-0.10, 0.16, 0.02, 0.30, 5.5, 20.5, '#A58E80', '#947D70', '#756155', 'brick');
        },
      });

      // 4. Courtyard Cylindrical Blue-Grey Steel Tanks & Overhead Copper Piping (4 tanks sorted back-to-front)
      const silos: Array<{ su: number; sv: number; rx: number; ry: number; h: number }> = [
        { su: 0.24, sv: -0.36, rx: 3.0, ry: 1.65, h: 17.5 },
        { su: 0.42, sv: -0.24, rx: 4.5, ry: 2.45, h: 15.5 },
        { su: 0.14, sv: 0.04, rx: 3.1, ry: 1.7, h: 18.0 },
        { su: 0.32, sv: 0.10, rx: 4.7, ry: 2.55, h: 15.8 },
      ];
      silos.sort((a, c) => isoPt(a.su, a.sv).depth - isoPt(c.su, c.sv).depth);
      for (const sl of silos) {
        subParts.push({
          depth: isoPt(sl.su, sl.sv).depth,
          draw: () => {
            const sp = isoPt(sl.su, sl.sv, 2.0);
            drawIsoCylinder(ctx, sp.x, sp.y, sl.rx, sl.ry, sl.h, z, '#697887', '#8695A3', 0);
            // Copper-rust connecting header pipe
            drawLocalPipe(
              [
                [sl.su - 0.06, sl.sv, 2.0 + sl.h - 2.5],
                [sl.su + 0.08, sl.sv, 2.0 + sl.h - 2.5],
              ],
              1.6,
              '#8A6248',
              '#B38564'
            );
          },
        });
      }

      // 5. Tall Narrow Pale-Concrete Turbine Hall + Switchgear Box
      subParts.push({
        depth: isoPt(0.62, -0.14).depth,
        draw: () => {
          drawLocalBox(0.48, -0.52, 0.74, 0.22, 2.0, 26.5, '#D4D2CC', '#B9B7B0', '#96948D', 'stone');
          // Small tan/olive switchgear enclosure at front-right corner of turbine hall
          drawLocalBox(0.68, 0.22, 0.86, 0.38, 2.0, 7.2, '#A89F84', '#8C846B', '#6E6753', 'metal');
        },
      });

      // 6. Towering Tapered Concrete Smokestack with Brown Inner Flue Tip
      subParts.push({
        depth: isoPt(0.80, -0.16).depth,
        draw: () => {
          const su = 0.80;
          const sv = -0.16;
          const pBase = isoPt(su, sv, 2.0);
          const stackH = 74;
          const pTop = isoPt(su, sv, 2.0 + stackH);
          const rBot = 4.6 * z;
          const rTop = 3.0 * z;

          // Subtle ground shadow ellipse when shadows enabled
          if (fx.showShadows) {
            ctx.fillStyle = 'rgba(10, 14, 20, 0.25)';
            ctx.beginPath();
            ctx.ellipse(pBase.x + 4 * z, pBase.y + 2 * z, rBot * 1.15, rBot * 0.62, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Smooth tapered concrete column gradient
          if (z < 0.65 || fx.quality === 'performance' || fx.quality === 'ultra_low') {
            ctx.fillStyle = '#B0AFA9';
          } else {
            const grad = ctx.createLinearGradient(pBase.x - rBot, pBase.y, pBase.x + rBot, pBase.y);
            grad.addColorStop(0, '#9A9993');
            grad.addColorStop(0.35, '#C8C7C1');
            grad.addColorStop(0.72, '#9C9B95');
            grad.addColorStop(1, '#72716C');
            ctx.fillStyle = grad;
          }
          ctx.beginPath();
          ctx.moveTo(pBase.x - rBot, pBase.y);
          ctx.lineTo(pTop.x - rTop, pTop.y);
          ctx.ellipse(pTop.x, pTop.y, rTop, rTop * 0.52, 0, Math.PI, 0, true);
          ctx.lineTo(pBase.x + rBot, pBase.y);
          ctx.ellipse(pBase.x, pBase.y, rBot, rBot * 0.52, 0, 0, Math.PI);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(20, 22, 26, 0.45)';
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          ctx.stroke();

          // Narrow dark brown/iron inner flue pipe protruding above concrete rim
          const tipW = Math.max(1.8, 2.4 * z);
          const tipH = 3.8 * z;
          ctx.fillStyle = '#5B4942';
          ctx.fillRect(pTop.x - tipW * 0.5, pTop.y - tipH, tipW, tipH);
          ctx.fillStyle = '#382D29';
          ctx.fillRect(pTop.x, pTop.y - tipH, tipW * 0.5, tipH);

          minTopY = Math.min(minTopY, pTop.y - tipH - 3 * z);

          // Rising coal smoke plume when active
          if (showParticles) {
            for (let p = 0; p < 3; p++) {
              const puff = (timeSec * 0.72 + b.x * 0.23 + p * 0.33) % 1;
              ctx.fillStyle = `rgba(218, 222, 228, ${0.46 * (1 - puff)})`;
              ctx.beginPath();
              ctx.arc(
                pTop.x + (puff * 11 - 1.5) * z,
                pTop.y - tipH - (2 + puff * 22) * z,
                (3.0 + puff * 6.2) * z,
                0,
                Math.PI * 2
              );
              ctx.fill();
            }
          }
        },
      });

      // 7. Front-Right Ribbed Precipitator Unit + Zig-Zag Staircase + Curved White Pipe + Blue Transformer Cubicle
      subParts.push({
        depth: isoPt(0.36, 0.48).depth,
        draw: () => {
          // Ribbed metallic precipitator housing with weathered patina top
          drawLocalBox(0.06, 0.28, 0.58, 0.64, 2.0, 12.2, '#9A9790', '#878B90', '#6B6F74', 'metal');
          if (showDetails && z >= 0.55) {
            // Subtle rust patina patch on top of precipitator
            drawLocalPoly(
              [
                isoPt(0.14, 0.34, 14.25),
                isoPt(0.50, 0.34, 14.25),
                isoPt(0.50, 0.58, 14.25),
                isoPt(0.14, 0.58, 14.25),
              ],
              'rgba(128, 102, 82, 0.35)'
            );
            // Vertical steel rib pilasters along front wall
            const faceV = isoPt(0.32, 0.645).depth > isoPt(0.32, 0.275).depth ? 0.645 : 0.275;
            ctx.strokeStyle = '#53575C';
            ctx.lineWidth = Math.max(0.8, 1.15 * z);
            for (const ru of [0.14, 0.24, 0.34, 0.44, 0.52]) {
              const rb = isoPt(ru, faceV, 2.0);
              const rt = isoPt(ru, faceV, 14.2);
              ctx.beginPath();
              ctx.moveTo(rb.x, rb.y);
              ctx.lineTo(rt.x, rt.y);
              ctx.stroke();
            }
            // Exterior zig-zag steel stairs on right end of precipitator
            const stairV = faceV > 0.5 ? 0.648 : 0.272;
            ctx.strokeStyle = '#CFD3D8';
            ctx.lineWidth = Math.max(0.75, 1.0 * z);
            const s0 = isoPt(0.46, stairV, 2.4);
            const s1 = isoPt(0.56, stairV, 6.2);
            const s2 = isoPt(0.46, stairV, 10.0);
            const s3 = isoPt(0.56, stairV, 13.6);
            ctx.beginPath();
            ctx.moveTo(s0.x, s0.y);
            ctx.lineTo(s1.x, s1.y);
            ctx.lineTo(s2.x, s2.y);
            ctx.lineTo(s3.x, s3.y);
            ctx.stroke();
          }

          // Curved white insulated pipe arching at right end of precipitator
          drawLocalPipe(
            [
              [0.58, 0.44, 2.4],
              [0.64, 0.44, 9.5],
              [0.58, 0.44, 11.2],
            ],
            3.0,
            '#EAEBE8',
            '#FFFFFF'
          );

          // Front-most slate-blue pump / transformer cubicle protruding along front edge
          drawLocalBox(0.42, 0.60, 0.72, 0.80, 0.0, 5.2, '#626D78', '#6E7D8E', '#53606E', 'metal');
        },
      });

      subParts.sort((a, c) => a.depth - c.depth);
      for (const part of subParts) part.draw();

      topLabelY = minTopY - 4 * z;
      break;
    }

    case 'wind_turbine': {
      drawPad(ctx, sx, sy, 1, 1, z, '#5E6E58', '#7D8F76');
      // Tapered tower
      ctx.fillStyle = '#DCE2E8';
      ctx.beginPath();
      ctx.moveTo(sx - 3.5 * z, sy);
      ctx.lineTo(sx - 1.5 * z, sy - 38 * z);
      ctx.lineTo(sx + 1.5 * z, sy - 38 * z);
      ctx.lineTo(sx + 3.5 * z, sy);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.translate(sx, sy - 38 * z);
      ctx.rotate(fx.showAnimatedMachinery ? timeSec * 3.2 : 0.35);
      ctx.strokeStyle = '#F4F1EA';
      ctx.lineWidth = Math.max(1.8, 2.5 * z);
      for (let a = 0; a < 3; a++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -15 * z);
        ctx.stroke();
      }
      ctx.restore();
      topLabelY = sy - 54 * z;
      break;
    }

    case 'solar_panel': {
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4E5863', '#6E7A87');
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const px = sx + (c - 0.5) * 18 * z - (r - 0.5) * 10 * z;
          const py = sy + (c - 0.5) * 9 * z + (r - 0.5) * 6 * z;
          drawIsoBoxTextured(ctx, {
            cx: px,
            cy: py,
            wTiles: 0.6,
            hTiles: 0.5,
            heightPx: 4,
            z,
            topCol: '#2F5B8C',
            leftCol: '#4B5561',
            rightCol: '#363E47',
            texture: 'glass',
            noShadow: true,
          });
        }
      }
      topLabelY = sy - 18 * z;
      break;
    }

    case 'water_wheel': {
      const hx = waterWheelPos ? waterWheelPos.hx : sx - 14 * z;
      const hy = waterWheelPos ? waterWheelPos.hy : sy - 7 * z;
      const wx = waterWheelPos ? waterWheelPos.wx : sx + 14 * z;
      const wy = waterWheelPos ? waterWheelPos.wy : sy + 7 * z;
      const inWater = waterWheelPos ? waterWheelPos.inWater : true;
      const spinning = inWater && running;

      // Isometric axis vector from house to wheel
      const ddx = wx - hx;
      const ddy = wy - hy;
      const sameSign = ddx * ddy >= 0;
      // Wheel plane horizontal tangent (perpendicular iso diagonal)
      const perpX = 0.894;
      const perpY = sameSign ? -0.447 : 0.447;
      // Axle direction normalized with positive downward y so back->front rim order is always right
      const axX = sameSign ? 0.894 : -0.894;
      const axY = 0.447;

      const wheelCx = wx;
      const wheelCy = wy - 5.5 * z;
      const R = 13.5 * z;
      const rInner = 9.2 * z;
      const halfThick = 3.8 * z;
      const spinAngle = spinning && fx.showAnimatedMachinery ? timeSec * 2.2 : 0.35;

      const drawHousePart = () => {
        drawPad(ctx, hx, hy, 1, 1, z, '#5B503E', '#786850');
        const box = drawIsoBoxTextured(ctx, {
          cx: hx,
          cy: hy,
          wTiles: 0.74,
          hTiles: 0.74,
          heightPx: 14,
          z,
          topCol: '#A8754E',
          leftCol: '#8A5A36',
          rightCol: '#694326',
          texture: 'brick',
          outline,
        });
        drawGableRoof(ctx, box, 8, z, '#7D5438', '#5E3D26', !sameSign);
        // Brass/copper generator dynamo housing & insulator on roof
        drawIsoCylinder(
          ctx,
          box.roofCenter.x + 3 * z,
          box.roofCenter.y - 2 * z,
          3.4,
          1.9,
          5.5,
          z,
          '#9E6B3B',
          '#E5B756'
        );
        ctx.fillStyle = spinning ? '#F5C969' : '#7A8694';
        ctx.beginPath();
        ctx.arc(box.roofCenter.x + 3 * z, box.roofCenter.y - 8 * z, 1.8 * z, 0, Math.PI * 2);
        ctx.fill();
        return box.topPt.y - 12 * z;
      };

      const drawAxleShaft = () => {
        const startX = hx + ddx * 0.28;
        const startY = hy + ddy * 0.28 - 6 * z;
        ctx.strokeStyle = '#2B3138';
        ctx.lineWidth = Math.max(2.6, 3.8 * z);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(wheelCx, wheelCy);
        ctx.stroke();

        ctx.strokeStyle = '#6B7682';
        ctx.lineWidth = Math.max(1.4, 2.0 * z);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(wheelCx, wheelCy);
        ctx.stroke();
      };

      const drawWheelPart = () => {
        const spinAnim = spinning && fx.showAnimatedMachinery;
        // Animated water wake & ripples around the wheel when in water
        if (inWater && fx.showAmbientAnimations) {
          const pulse = spinAnim ? (timeSec * 1.4) % 1 : 0;
          ctx.strokeStyle = `rgba(176, 226, 255, ${spinAnim ? 0.55 - pulse * 0.35 : 0.25})`;
          ctx.lineWidth = Math.max(1, 1.3 * z);
          ctx.beginPath();
          ctx.ellipse(
            wx,
            wy + 1.5 * z,
            (11 + pulse * 5) * z,
            (5.5 + pulse * 2.5) * z,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();

          if (spinAnim) {
            // Secondary ripple
            const p2 = (pulse + 0.5) % 1;
            ctx.strokeStyle = `rgba(210, 240, 255, ${0.48 - p2 * 0.35})`;
            ctx.beginPath();
            ctx.ellipse(
              wx,
              wy + 1.5 * z,
              (10 + p2 * 6) * z,
              (5 + p2 * 3) * z,
              0,
              0,
              Math.PI * 2
            );
            ctx.stroke();
          }
        }

        const backCx = wheelCx - axX * halfThick;
        const backCy = wheelCy - axY * halfThick;
        const frontCx = wheelCx + axX * halfThick;
        const frontCy = wheelCy + axY * halfThick;

        const rimPt = (cx0: number, cy0: number, ang: number, rad: number) => ({
          x: cx0 + Math.cos(ang) * rad * perpX,
          y: cy0 + Math.cos(ang) * rad * perpY - Math.sin(ang) * rad,
        });

        const drawWheelFace = (cx0: number, cy0: number, timberCol: string, rimCol: string) => {
          // 8 radial spokes
          ctx.strokeStyle = timberCol;
          ctx.lineWidth = Math.max(1.4, 2.0 * z);
          for (let i = 0; i < 8; i++) {
            const a = spinAngle + (i * Math.PI) / 4;
            const pOut = rimPt(cx0, cy0, a, R * 0.92);
            ctx.beginPath();
            ctx.moveTo(cx0, cy0);
            ctx.lineTo(pOut.x, pOut.y);
            ctx.stroke();
          }

          // Outer wheel ring (sampled 24-gon in isometric 3D projection)
          ctx.strokeStyle = rimCol;
          ctx.lineWidth = Math.max(2, 2.8 * z);
          ctx.beginPath();
          for (let s = 0; s <= 24; s++) {
            const a = (s / 24) * Math.PI * 2;
            const p = rimPt(cx0, cy0, a, R);
            if (s === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();

          ctx.strokeStyle = timberCol;
          ctx.lineWidth = Math.max(1.2, 1.8 * z);
          ctx.beginPath();
          for (let s = 0; s <= 24; s++) {
            const a = (s / 24) * Math.PI * 2;
            const p = rimPt(cx0, cy0, a, R * 0.84);
            if (s === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        };

        // 1. Back wheel rim & spokes
        drawWheelFace(backCx, backCy, '#5E3B22', '#3B424A');

        // 2. 8 wooden paddle blades spanning between back and front rims
        for (let i = 0; i < 8; i++) {
          const a = spinAngle + (i * Math.PI) / 4;
          const bOut = rimPt(backCx, backCy, a, R);
          const bIn = rimPt(backCx, backCy, a, rInner);
          const fOut = rimPt(frontCx, frontCy, a, R);
          const fIn = rimPt(frontCx, frontCy, a, rInner);

          const dipped = bOut.y > wy - 1 * z || fOut.y > wy - 1 * z;
          ctx.fillStyle = dipped ? '#6B4326' : '#9E6B40';
          ctx.strokeStyle = '#2B1B10';
          ctx.lineWidth = Math.max(0.8, 1.0 * z);
          ctx.beginPath();
          ctx.moveTo(bOut.x, bOut.y);
          ctx.lineTo(fOut.x, fOut.y);
          ctx.lineTo(fIn.x, fIn.y);
          ctx.lineTo(bIn.x, bIn.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // 3. Front wheel rim & spokes
        drawWheelFace(frontCx, frontCy, '#A8754E', '#4F5963');

        // 4. Water surface splash & submersion mask over the lower arc in river water
        if (inWater) {
          ctx.fillStyle = 'rgba(42, 102, 146, 0.56)';
          ctx.beginPath();
          ctx.ellipse(wx, wy + 4.5 * z, 14 * z, 6.2 * z, 0, 0, Math.PI);
          ctx.fill();

          // Churning whitewater foam streaks where paddles cut the water
          const spinAnim = spinning && fx.showAnimatedMachinery;
          ctx.strokeStyle = spinAnim ? 'rgba(218, 244, 255, 0.85)' : 'rgba(175, 222, 248, 0.45)';
          ctx.lineWidth = Math.max(1.2, 1.7 * z);
          const foamShift = spinAnim ? Math.sin(timeSec * 8) * 1.5 * z : 0;
          ctx.beginPath();
          ctx.moveTo(wx - 10 * z, wy + 2.5 * z + foamShift * 0.4);
          ctx.quadraticCurveTo(wx, wy + 4.2 * z - foamShift * 0.3, wx + 10 * z, wy + 2.2 * z);
          ctx.stroke();

          if (spinning && fx.showParticlesAndSmoke) {
            ctx.fillStyle = 'rgba(230, 248, 255, 0.85)';
            for (let d = 0; d < 3; d++) {
              const phase = (timeSec * 3.6 + d * 0.33) % 1;
              const dropX = wx + (d - 1) * 5.5 * z + Math.sin(timeSec * 4 + d) * 2 * z;
              const dropY = wy + 1 * z - Math.sin(phase * Math.PI) * 5 * z;
              ctx.beginPath();
              ctx.arc(dropX, dropY, 1.1 * z, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // 5. Outer wooden support piling & brass central hub
        ctx.strokeStyle = '#4A3321';
        ctx.lineWidth = Math.max(2, 2.8 * z);
        ctx.beginPath();
        ctx.moveTo(frontCx + axX * 2.5 * z, wy + 4 * z);
        ctx.lineTo(frontCx + axX * 1.5 * z, frontCy);
        ctx.stroke();

        ctx.fillStyle = '#C49A57';
        ctx.strokeStyle = '#2B2012';
        ctx.lineWidth = Math.max(0.9, 1.1 * z);
        ctx.beginPath();
        ctx.arc(frontCx, frontCy, 2.7 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };

      if (wy > hy) {
        topLabelY = drawHousePart();
        drawAxleShaft();
        drawWheelPart();
      } else {
        drawWheelPart();
        drawAxleShaft();
        topLabelY = drawHousePart();
      }
      break;
    }

    case 'water_tower': {
      drawPad(ctx, sx, sy, 1, 1, z, '#5A6169', '#7C8691');
      // Steel legs
      ctx.strokeStyle = '#6A737D';
      ctx.lineWidth = Math.max(1.5, 2 * z);
      ctx.beginPath();
      ctx.moveTo(sx - 8 * z, sy);
      ctx.lineTo(sx - 5 * z, sy - 18 * z);
      ctx.moveTo(sx + 8 * z, sy);
      ctx.lineTo(sx + 5 * z, sy - 18 * z);
      ctx.moveTo(sx, sy + 4 * z);
      ctx.lineTo(sx, sy - 18 * z);
      ctx.stroke();
      drawIsoCylinder(ctx, sx, sy - 17 * z, 10, 5.2, 11, z, '#698BA8', '#8AB4D8', 6);
      topLabelY = sy - 36 * z;
      break;
    }

    case 'research_center': {
      // 2x2 Reichstag-inspired glass cupola: stone terrace plinth, transparent ribbed glass dome,
      // interior double-helix spiral ramps, central inverted mirrored funnel, open oculus & curved gantry rail
      drawPad(ctx, sx, sy, dispW, dispH, z, '#4E5661', '#7A8596');
      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.86,
        hTiles: dispH * 0.86,
        heightPx: 5,
        z,
        topCol: '#8C95A0',
        leftCol: '#69727D',
        rightCol: '#4F5761',
        texture: 'stone',
        outline,
      });

      const cx = box.roofCenter.x;
      const baseCy = box.roofCenter.y + 1 * z;
      const R = 29;
      const H = 33;
      const maxPhi = 1.23; // leaves open circular oculus at crown

      const domePt = (t: number, theta: number, radScale = 1) => {
        const phi = t * maxPhi;
        const r = R * Math.cos(phi) * radScale;
        const elev = H * Math.sin(phi);
        return {
          x: cx + Math.cos(theta) * r * z,
          y: baseCy + Math.sin(theta) * r * 0.5 * z - elev * z,
        };
      };

      // 1. Interior dark stone & glass floor disc under dome
      ctx.fillStyle = '#333C47';
      ctx.beginPath();
      ctx.ellipse(cx, baseCy, R * z, R * 0.5 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 200, 220, 0.35)';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.stroke();

      // 2. Back half of the glass dome shell (behind central cone & ramps)
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const p = domePt(t, Math.PI);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      for (let i = 0; i <= 16; i++) {
        const theta = Math.PI + (i / 16) * Math.PI;
        const p = domePt(1, theta);
        ctx.lineTo(p.x, p.y);
      }
      for (let i = 16; i >= 0; i--) {
        const t = i / 16;
        const p = domePt(t, 0);
        ctx.lineTo(p.x, p.y);
      }
      for (let i = 16; i >= 0; i--) {
        const theta = Math.PI + (i / 16) * Math.PI;
        const p = domePt(0, theta);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(155, 182, 204, 0.24)';
      ctx.fill();
      ctx.restore();

      // Back horizontal steel rings & vertical meridian ribs
      const ringCount = 10;
      const ribCount = 16;
      if (z >= 0.45) {
        ctx.strokeStyle = 'rgba(54, 65, 78, 0.62)';
        ctx.lineWidth = Math.max(0.6, 0.85 * z);
        for (let r = 1; r < ringCount; r++) {
          const t = r / ringCount;
          const phi = t * maxPhi;
          const rr = R * Math.cos(phi) * z;
          const ry = rr * 0.5;
          const ey = baseCy - H * Math.sin(phi) * z;
          ctx.beginPath();
          ctx.ellipse(cx, ey, rr, ry, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
        }
        for (let m = 0; m < ribCount; m++) {
          const theta = (m / ribCount) * Math.PI * 2;
          if (Math.sin(theta) >= -0.05) continue;
          ctx.beginPath();
          for (let s = 0; s <= 10; s++) {
            const p = domePt(s / 10, theta);
            if (s === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
      }

      // Helper for drawing front or back segments of the interior double-helix ramps
      const drawSpiralHelix = (frontPass: boolean) => {
        if (z < 0.5) return;
        const steps = 44;
        const turns = 1.65;
        for (const phaseOffset of [0, Math.PI]) {
          for (let i = 0; i < steps; i++) {
            const f0 = i / steps;
            const f1 = (i + 1) / steps;
            const t0 = 0.05 + f0 * 0.80;
            const t1 = 0.05 + f1 * 0.80;
            const th0 = phaseOffset + f0 * Math.PI * 2 * turns;
            const th1 = phaseOffset + f1 * Math.PI * 2 * turns;
            const midSin = Math.sin((th0 + th1) * 0.5);
            if (frontPass ? midSin < 0 : midSin >= 0) continue;

            const o0 = domePt(t0, th0, 0.90);
            const o1 = domePt(t1, th1, 0.90);
            const i0 = domePt(t0, th0, 0.72);
            const i1 = domePt(t1, th1, 0.72);

            ctx.fillStyle = frontPass ? 'rgba(218, 228, 238, 0.78)' : 'rgba(155, 170, 186, 0.55)';
            ctx.beginPath();
            ctx.moveTo(o0.x, o0.y);
            ctx.lineTo(o1.x, o1.y);
            ctx.lineTo(i1.x, i1.y);
            ctx.lineTo(i0.x, i0.y);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = frontPass ? 'rgba(48, 58, 70, 0.75)' : 'rgba(48, 58, 70, 0.45)';
            ctx.lineWidth = Math.max(0.6, 0.85 * z);
            ctx.beginPath();
            ctx.moveTo(o0.x, o0.y - 1.4 * z);
            ctx.lineTo(o1.x, o1.y - 1.4 * z);
            ctx.stroke();
          }
        }
      };

      // 3. Back arcs of the interior spiral ramps
      drawSpiralHelix(false);

      // 4. Central Inverted Mirrored Funnel / Light-Cone Core
      const coneBotR = 4.6;
      const coneTopR = 10.6;
      const coneBotY = baseCy - 1.5 * z;
      const coneTopY = baseCy - 28.5 * z;
      const funnelGrad = ctx.createLinearGradient(cx - coneTopR * z, coneTopY, cx + coneTopR * z, coneTopY);
      funnelGrad.addColorStop(0, '#D7E6F2');
      funnelGrad.addColorStop(0.28, '#F2F7FB');
      funnelGrad.addColorStop(0.65, '#99AFC2');
      funnelGrad.addColorStop(1, '#5F7387');

      ctx.fillStyle = funnelGrad;
      ctx.beginPath();
      ctx.ellipse(cx, coneBotY, coneBotR * z, coneBotR * 0.5 * z, 0, 0, Math.PI);
      ctx.lineTo(cx - coneTopR * z, coneTopY);
      ctx.ellipse(cx, coneTopY, coneTopR * z, coneTopR * 0.5 * z, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(42, 54, 66, 0.72)';
      ctx.lineWidth = Math.max(0.7, 0.95 * z);
      ctx.stroke();

      // Mirror panel horizontal & vertical lines on the inverted cone
      if (z >= 0.55) {
        ctx.strokeStyle = 'rgba(52, 68, 84, 0.36)';
        ctx.lineWidth = Math.max(0.55, 0.75 * z);
        for (let f = 1; f <= 4; f++) {
          const k = f / 5;
          const ry = coneBotY + (coneTopY - coneBotY) * k;
          const rr = (coneBotR + (coneTopR - coneBotR) * k) * z;
          ctx.beginPath();
          ctx.ellipse(cx, ry, rr, rr * 0.5, 0, 0, Math.PI);
          ctx.stroke();
        }
        for (const a of [0.22 * Math.PI, 0.42 * Math.PI, 0.62 * Math.PI, 0.82 * Math.PI]) {
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * coneBotR * z, coneBotY + Math.sin(a) * coneBotR * 0.5 * z);
          ctx.lineTo(cx + Math.cos(a) * coneTopR * z, coneTopY + Math.sin(a) * coneTopR * 0.5 * z);
          ctx.stroke();
        }
      }

      // Funnel top opening + subtle active research illumination
      const pulse = showParticles ? 0.55 + 0.2 * Math.sin(timeSec * 3.2) : (running ? 0.45 : 0.22);
      ctx.fillStyle = running ? `rgba(142, 224, 245, ${pulse.toFixed(2)})` : '#6A8399';
      ctx.beginPath();
      ctx.ellipse(cx, coneTopY, coneTopR * z, coneTopR * 0.5 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3B4856';
      ctx.lineWidth = Math.max(0.8, 1.1 * z);
      ctx.stroke();

      // 5. Front arcs of the interior spiral ramps (visible through front glass)
      drawSpiralHelix(true);

      // 6. Front translucent glass dome glaze & specular sky highlights
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const theta = (i / 18) * Math.PI;
        const p = domePt(0, theta);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const p = domePt(t, Math.PI);
        ctx.lineTo(p.x, p.y);
      }
      for (let i = 18; i >= 0; i--) {
        const theta = (i / 18) * Math.PI;
        const p = domePt(1, theta);
        ctx.lineTo(p.x, p.y);
      }
      for (let i = 14; i >= 0; i--) {
        const t = i / 14;
        const p = domePt(t, 0);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();

      const glassGrad = ctx.createLinearGradient(cx - R * z, baseCy - H * z, cx + R * z, baseCy);
      glassGrad.addColorStop(0, 'rgba(235, 246, 255, 0.34)');
      glassGrad.addColorStop(0.45, 'rgba(186, 214, 232, 0.16)');
      glassGrad.addColorStop(1, 'rgba(110, 140, 165, 0.28)');
      ctx.fillStyle = glassGrad;
      ctx.fill();
      ctx.restore();

      // Front horizontal steel rings (louvered glass-and-steel tier look)
      for (let r = 0; r <= ringCount; r++) {
        const t = r / ringCount;
        const phi = t * maxPhi;
        const rr = R * Math.cos(phi) * z;
        const ry = rr * 0.5;
        const ey = baseCy - H * Math.sin(phi) * z;

        // Subtle bright glass lip reflection
        if (z >= 0.55) {
          ctx.strokeStyle = 'rgba(236, 244, 252, 0.65)';
          ctx.lineWidth = Math.max(0.6, 0.85 * z);
          ctx.beginPath();
          ctx.ellipse(cx, ey - 0.6 * z, rr, ry, 0, 0.12 * Math.PI, 0.88 * Math.PI);
          ctx.stroke();
        }

        ctx.strokeStyle = r === 0 || r === ringCount ? '#394450' : '#455260';
        ctx.lineWidth =
          r === 0 || r === ringCount ? Math.max(1.1, 1.5 * z) : Math.max(0.75, 1.05 * z);
        ctx.beginPath();
        ctx.ellipse(cx, ey, rr, ry, 0, 0, Math.PI);
        ctx.stroke();
      }

      // Front curved vertical steel meridian ribs
      for (let m = 0; m < ribCount; m++) {
        const theta = (m / ribCount) * Math.PI * 2;
        if (Math.sin(theta) < -0.05) continue;
        ctx.strokeStyle = '#3E4A57';
        ctx.lineWidth = Math.max(0.8, 1.1 * z);
        ctx.beginPath();
        for (let s = 0; s <= 12; s++) {
          const p = domePt(s / 12, theta);
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();

        if (z >= 0.65 && Math.cos(theta) < 0.2) {
          ctx.strokeStyle = 'rgba(230, 240, 248, 0.48)';
          ctx.lineWidth = Math.max(0.5, 0.7 * z);
          ctx.beginPath();
          for (let s = 0; s <= 12; s++) {
            const p = domePt(s / 12, theta);
            if (s === 0) ctx.moveTo(p.x - 0.7 * z, p.y);
            else ctx.lineTo(p.x - 0.7 * z, p.y);
          }
          ctx.stroke();
        }
      }

      // Open circular oculus ring at the top of the dome
      const oculusR = R * Math.cos(maxPhi) * z;
      const oculusY = baseCy - H * Math.sin(maxPhi) * z;
      ctx.strokeStyle = '#394450';
      ctx.lineWidth = Math.max(1.2, 1.7 * z);
      ctx.beginPath();
      ctx.ellipse(cx, oculusY, oculusR, oculusR * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(236, 244, 250, 0.72)';
      ctx.lineWidth = Math.max(0.6, 0.85 * z);
      ctx.beginPath();
      ctx.ellipse(cx, oculusY - 0.6 * z, oculusR * 0.95, oculusR * 0.47, 0, Math.PI, Math.PI * 2);
      ctx.stroke();

      // 7. Signature curved exterior maintenance gantry rail & base housing (front-right)
      const railTheta = Math.PI * 0.36;
      ctx.strokeStyle = '#333E4A';
      ctx.lineWidth = Math.max(2.0, 2.8 * z);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let s = 0; s <= 14; s++) {
        const t = (s / 14) * 1.05;
        const p = domePt(t, railTheta, 1.035);
        if (s === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#C8D3DE';
      ctx.lineWidth = Math.max(1.0, 1.45 * z);
      ctx.beginPath();
      for (let s = 0; s <= 14; s++) {
        const t = (s / 14) * 1.05;
        const p = domePt(t, railTheta, 1.035);
        if (s === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.lineCap = 'butt';

      // Base carriage cover housing at foot of curved rail
      const railFoot = domePt(0, railTheta, 1.04);
      ctx.fillStyle = '#8B97A4';
      ctx.strokeStyle = '#36414D';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.beginPath();
      ctx.moveTo(railFoot.x - 4.2 * z, railFoot.y + 1.5 * z);
      ctx.lineTo(railFoot.x + 4.2 * z, railFoot.y + 1.5 * z);
      ctx.lineTo(railFoot.x + 3.4 * z, railFoot.y - 4.2 * z);
      ctx.lineTo(railFoot.x, railFoot.y - 5.6 * z);
      ctx.lineTo(railFoot.x - 3.4 * z, railFoot.y - 4.2 * z);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Selection highlight around dome silhouette when selected
      if (outline) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1.8, 2.2 * z);
        ctx.beginPath();
        ctx.ellipse(cx, baseCy, R * z, R * 0.5 * z, 0, 0, Math.PI);
        ctx.stroke();
        ctx.beginPath();
        for (let s = 0; s <= 14; s++) {
          const p = domePt(s / 14, Math.PI);
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        for (let s = 0; s <= 14; s++) {
          const p = domePt(1, Math.PI + (s / 14) * Math.PI);
          ctx.lineTo(p.x, p.y);
        }
        for (let s = 14; s >= 0; s--) {
          const p = domePt(s / 14, 0);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      topLabelY = baseCy - 40 * z;
      break;
    }

    default: {
      const box = drawIsoBoxTextured(ctx, {
        cx: sx,
        cy: sy,
        wTiles: dispW * 0.82,
        hTiles: dispH * 0.82,
        heightPx: 18,
        z,
        topCol: def.roofColor,
        leftCol: def.color,
        rightCol: shadeHex(def.color, -22),
        texture: 'brick',
        outline,
      });
      drawGableRoof(ctx, box, 7, z, def.roofColor, def.color, true);
      topLabelY = box.topPt.y - 10 * z;
    }
  }

  return topLabelY;
}
