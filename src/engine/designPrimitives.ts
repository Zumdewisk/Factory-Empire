import { wallFinish } from './artDirection';
import { BuildingDef, BuildingInstance, Direction } from '../types/game';
import {
  drawIsoBoxTextured,
  drawIsoCylinder,
  drawPad,
  shadeHex,
  TILE_H,
  TILE_W,
  WallTexture,
} from './buildingRenderer';
import { getRenderEffectsConfig } from './stateCache';

export interface IsoPt {
  x: number;
  y: number;
  depth: number;
}

export interface LocalBoxResult {
  t00: IsoPt;
  t10: IsoPt;
  t11: IsoPt;
  t01: IsoPt;
  topY: number;
}

export interface BuildingDesignContext {
  ctx: CanvasRenderingContext2D;
  sx: number;
  sy: number;
  z: number;
  b: BuildingInstance;
  def: BuildingDef;
  dispW: number;
  dispH: number;
  dispDir: Direction;
  running: boolean;
  animRunning: boolean;
  showParticles: boolean;
  timeSec: number;
  outline?: string;
  stationSignalStatus?: 'green' | 'yellow' | 'red' | 'idle';
  isoPt: (lu: number, lv: number, elevPx?: number) => IsoPt;
  drawLocalPoly: (pts: Array<{ x: number; y: number }>, fill: string, stroke?: string, lineW?: number) => void;
  drawLocalBox: (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    heightPx: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
    texture?: WallTexture,
    boxOutline?: string
  ) => LocalBoxResult;
  drawLocalGable: (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    peakPx: number,
    roofCol: string,
    gableCol: string,
    alongU?: boolean,
    ribCol?: string
  ) => number;
  drawLocalSawtooth: (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    teeth: number,
    peakPx: number,
    roofCol: string,
    glassCol: string,
    alongU?: boolean
  ) => number;
  drawLocalPipe: (
    pts: Array<[number, number, number]>,
    widthPx: number,
    col: string,
    highlightCol?: string
  ) => void;
  drawLocalVentFan: (
    lu: number,
    lv: number,
    elevPx: number,
    radiusPx: number,
    housingCol?: string,
    bladeCol?: string
  ) => void;
  drawLocalWallPanel: (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    elev0: number,
    elev1: number,
    fill: string,
    stroke?: string
  ) => void;
  drawLocalCrate: (lu: number, lv: number, baseElev: number, size: number, heightPx: number, col: string) => void;
  drawPadBase: (fill: string, border: string) => void;
  drawCylinderAt: (
    lu: number,
    lv: number,
    elevPx: number,
    rxPx: number,
    ryPx: number,
    heightPx: number,
    bodyCol: string,
    topCol: string,
    conePeakPx?: number
  ) => IsoPt;
}

export function createDesignContext(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  def: BuildingDef,
  dispW: number,
  dispH: number,
  camRot: Direction,
  running: boolean,
  timeSec: number,
  outline?: string,
  stationSignalStatus?: 'green' | 'yellow' | 'red' | 'idle'
): BuildingDesignContext {
  const dispDir = ((b.rotation + camRot) % 4) as Direction;
  const isoHw = (TILE_W / 2) * z * 0.86;
  const isoHh = (TILE_H / 2) * z * 0.86;

  const rotUV = (lu: number, lv: number): [number, number] => {
    if (dispDir === 0) return [lu, lv];
    if (dispDir === 1) return [-lv, lu];
    if (dispDir === 2) return [-lu, -lv];
    return [lv, -lu];
  };

  const isoPt = (lu: number, lv: number, elevPx = 0): IsoPt => {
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

  const fx = getRenderEffectsConfig();

  const drawWallTex = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    pxH: number,
    tex: WallTexture,
    isRight: boolean
  ) => {
    if (
      tex === 'none' ||
      z < 0.55 ||
      !fx.showBuildingDetails ||
      fx.quality === 'performance' ||
      fx.quality === 'ultra_low'
    ) {
      return;
    }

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
  ): LocalBoxResult => {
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
      { b: b00, t: t00 },
      { b: b10, t: t10 },
      { b: b11, t: t11 },
      { b: b01, t: t01 },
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
      drawWallTex(pStart.t.x, pStart.t.y, pEnd.t.x, pEnd.t.y, pxH, texture, isRight);
      wallFinish(ctx, pStart.t.x, pStart.t.y, pEnd.t.x, pEnd.t.y, pxH, z, texture);
    };

    drawSide(sideA, frontC);
    drawSide(frontC, sideB);

    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(t00.x, t00.y);
    ctx.lineTo(t10.x, t10.y);
    ctx.lineTo(t11.x, t11.y);
    ctx.lineTo(t01.x, t01.y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = boxOutline || 'rgba(18, 22, 28, 0.48)';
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

  const drawLocalGable = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    peakPx: number,
    roofCol: string,
    gableCol: string,
    alongU = true,
    ribCol?: string
  ): number => {
    const uMid = (u0 + u1) * 0.5;
    const vMid = (v0 + v1) * 0.5;
    const e00 = isoPt(u0, v0, baseElev);
    const e10 = isoPt(u1, v0, baseElev);
    const e11 = isoPt(u1, v1, baseElev);
    const e01 = isoPt(u0, v1, baseElev);
    const peakElev = baseElev + peakPx;

    if (alongU) {
      const rA = isoPt(u0, vMid, peakElev);
      const rB = isoPt(u1, vMid, peakElev);
      const slopeA = { pts: [e00, e10, rB, rA], depth: isoPt(uMid, v0, baseElev).depth, lv: v0 };
      const slopeB = { pts: [e01, e11, rB, rA], depth: isoPt(uMid, v1, baseElev).depth, lv: v1 };
      const gableA = { pts: [e00, e01, rA], depth: isoPt(u0, vMid, baseElev).depth };
      const gableB = { pts: [e10, e11, rB], depth: isoPt(u1, vMid, baseElev).depth };

      const slopes = [slopeA, slopeB].sort((a, c) => a.depth - c.depth);
      const gables = [gableA, gableB].sort((a, c) => a.depth - c.depth);
      drawLocalPoly(gables[0].pts, shadeHex(gableCol, -12), 'rgba(18,22,28,0.42)', 0.8);
      drawLocalPoly(slopes[0].pts, shadeHex(roofCol, -16), 'rgba(18,22,28,0.45)', 0.9);
      drawLocalPoly(slopes[1].pts, roofCol, 'rgba(18,22,28,0.45)', 0.9);
      drawLocalPoly(gables[1].pts, gableCol, 'rgba(18,22,28,0.45)', 0.8);

      if (ribCol && z >= 0.55 && fx.showBuildingDetails) {
        ctx.strokeStyle = ribCol;
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        for (let i = 1; i <= 4; i++) {
          const lu = u0 + (u1 - u0) * (i / 5);
          const pE = isoPt(lu, slopes[1].lv, baseElev);
          const pR = isoPt(lu, vMid, peakElev);
          ctx.beginPath();
          ctx.moveTo(pE.x, pE.y);
          ctx.lineTo(pR.x, pR.y);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(20, 22, 26, 0.55)';
      ctx.lineWidth = Math.max(0.9, 1.3 * z);
      ctx.beginPath();
      ctx.moveTo(rA.x, rA.y);
      ctx.lineTo(rB.x, rB.y);
      ctx.stroke();
      return Math.min(rA.y, rB.y);
    } else {
      const rA = isoPt(uMid, v0, peakElev);
      const rB = isoPt(uMid, v1, peakElev);
      const slopeA = { pts: [e00, e01, rB, rA], depth: isoPt(u0, vMid, baseElev).depth, lu: u0 };
      const slopeB = { pts: [e10, e11, rB, rA], depth: isoPt(u1, vMid, baseElev).depth, lu: u1 };
      const gableA = { pts: [e00, e10, rA], depth: isoPt(uMid, v0, baseElev).depth };
      const gableB = { pts: [e01, e11, rB], depth: isoPt(uMid, v1, baseElev).depth };

      const slopes = [slopeA, slopeB].sort((a, c) => a.depth - c.depth);
      const gables = [gableA, gableB].sort((a, c) => a.depth - c.depth);
      drawLocalPoly(gables[0].pts, shadeHex(gableCol, -12), 'rgba(18,22,28,0.42)', 0.8);
      drawLocalPoly(slopes[0].pts, shadeHex(roofCol, -16), 'rgba(18,22,28,0.45)', 0.9);
      drawLocalPoly(slopes[1].pts, roofCol, 'rgba(18,22,28,0.45)', 0.9);
      drawLocalPoly(gables[1].pts, gableCol, 'rgba(18,22,28,0.45)', 0.8);

      if (ribCol && z >= 0.55 && fx.showBuildingDetails) {
        ctx.strokeStyle = ribCol;
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        for (let i = 1; i <= 4; i++) {
          const lv = v0 + (v1 - v0) * (i / 5);
          const pE = isoPt(slopes[1].lu, lv, baseElev);
          const pR = isoPt(uMid, lv, peakElev);
          ctx.beginPath();
          ctx.moveTo(pE.x, pE.y);
          ctx.lineTo(pR.x, pR.y);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(20, 22, 26, 0.55)';
      ctx.lineWidth = Math.max(0.9, 1.3 * z);
      ctx.beginPath();
      ctx.moveTo(rA.x, rA.y);
      ctx.lineTo(rB.x, rB.y);
      ctx.stroke();
      return Math.min(rA.y, rB.y);
    }
  };

  const drawLocalSawtooth = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    baseElev: number,
    teeth: number,
    peakPx: number,
    roofCol: string,
    glassCol: string,
    alongU = true
  ): number => {
    let minY = Infinity;
    const indices: number[] = [];
    for (let i = 0; i < teeth; i++) indices.push(i);
    if (alongU) {
      const dirDepth = isoPt(u1, (v0 + v1) * 0.5, baseElev).depth - isoPt(u0, (v0 + v1) * 0.5, baseElev).depth;
      if (dirDepth < 0) indices.reverse();
      for (const i of indices) {
        const ua = u0 + ((u1 - u0) * i) / teeth;
        const ub = u0 + ((u1 - u0) * (i + 1)) / teeth;
        const b0 = isoPt(ua, v0, baseElev);
        const b1 = isoPt(ua, v1, baseElev);
        const p0 = isoPt(ub, v0, baseElev + peakPx);
        const p1 = isoPt(ub, v1, baseElev + peakPx);
        const g0 = isoPt(ub, v0, baseElev);
        const g1 = isoPt(ub, v1, baseElev);
        minY = Math.min(minY, p0.y, p1.y);
        if (dirDepth >= 0) {
          drawLocalPoly([b0, b1, p1, p0], roofCol, 'rgba(18,22,28,0.45)', 0.8);
          drawLocalPoly([p0, p1, g1, g0], glassCol, 'rgba(18,22,28,0.45)', 0.8);
        } else {
          drawLocalPoly([p0, p1, g1, g0], glassCol, 'rgba(18,22,28,0.45)', 0.8);
          drawLocalPoly([b0, b1, p1, p0], roofCol, 'rgba(18,22,28,0.45)', 0.8);
        }
      }
    } else {
      const dirDepth = isoPt((u0 + u1) * 0.5, v1, baseElev).depth - isoPt((u0 + u1) * 0.5, v0, baseElev).depth;
      if (dirDepth < 0) indices.reverse();
      for (const i of indices) {
        const va = v0 + ((v1 - v0) * i) / teeth;
        const vb = v0 + ((v1 - v0) * (i + 1)) / teeth;
        const b0 = isoPt(u0, va, baseElev);
        const b1 = isoPt(u1, va, baseElev);
        const p0 = isoPt(u0, vb, baseElev + peakPx);
        const p1 = isoPt(u1, vb, baseElev + peakPx);
        const g0 = isoPt(u0, vb, baseElev);
        const g1 = isoPt(u1, vb, baseElev);
        minY = Math.min(minY, p0.y, p1.y);
        if (dirDepth >= 0) {
          drawLocalPoly([b0, b1, p1, p0], roofCol, 'rgba(18,22,28,0.45)', 0.8);
          drawLocalPoly([p0, p1, g1, g0], glassCol, 'rgba(18,22,28,0.45)', 0.8);
        } else {
          drawLocalPoly([p0, p1, g1, g0], glassCol, 'rgba(18,22,28,0.45)', 0.8);
          drawLocalPoly([b0, b1, p1, p0], roofCol, 'rgba(18,22,28,0.45)', 0.8);
        }
      }
    }
    return minY;
  };

  const drawLocalPipe = (
    pts: Array<[number, number, number]>,
    widthPx: number,
    col: string,
    highlightCol?: string
  ) => {
    if (pts.length < 2) return;
    const screenPts = pts.map(([lu, lv, el]) => isoPt(lu, lv, el));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#141920';
    ctx.lineWidth = Math.max(1.8, (widthPx + 1.2) * z);
    ctx.beginPath();
    ctx.moveTo(screenPts[0].x, screenPts[0].y);
    for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
    ctx.stroke();

    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.1, widthPx * z);
    ctx.beginPath();
    ctx.moveTo(screenPts[0].x, screenPts[0].y);
    for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
    ctx.stroke();

    if (highlightCol && z >= 0.7 && fx.showBuildingDetails) {
      ctx.strokeStyle = highlightCol;
      ctx.lineWidth = Math.max(0.6, widthPx * 0.35 * z);
      ctx.beginPath();
      ctx.moveTo(screenPts[0].x, screenPts[0].y - 0.5 * z);
      for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y - 0.5 * z);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
  };

  const drawLocalVentFan = (
    lu: number,
    lv: number,
    elevPx: number,
    radiusPx: number,
    housingCol = '#35414B',
    bladeCol = '#9BA6AF'
  ) => {
    const pt = isoPt(lu, lv, elevPx);
    const rx = radiusPx * z;
    const ry = radiusPx * 0.54 * z;
    ctx.fillStyle = housingCol;
    ctx.strokeStyle = '#101419';
    ctx.lineWidth = Math.max(0.8, 1.0 * z);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#171D24';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx * 0.76, ry * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();

    const spin = running && fx.showAnimatedMachinery ? timeSec * 7.5 : 0.4;
    ctx.strokeStyle = bladeCol;
    ctx.lineWidth = Math.max(1.0, 1.4 * z);
    for (let k = 0; k < 3; k++) {
      const a = spin + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + Math.cos(a) * rx * 0.68, pt.y + Math.sin(a) * ry * 0.68);
      ctx.stroke();
    }
  };

  const drawLocalWallPanel = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    elev0: number,
    elev1: number,
    fill: string,
    stroke?: string
  ) => {
    const p0 = isoPt(u0, v0, elev0);
    const p1 = isoPt(u1, v1, elev0);
    const p2 = isoPt(u1, v1, elev1);
    const p3 = isoPt(u0, v0, elev1);
    drawLocalPoly([p0, p1, p2, p3], fill, stroke, 0.7);
  };

  const drawLocalCrate = (
    lu: number,
    lv: number,
    baseElev: number,
    size: number,
    heightPx: number,
    col: string
  ) => {
    drawLocalBox(
      lu - size * 0.5,
      lv - size * 0.5,
      lu + size * 0.5,
      lv + size * 0.5,
      baseElev,
      heightPx,
      shadeHex(col, 16),
      col,
      shadeHex(col, -20),
      'wood'
    );
  };

  const drawPadBase = (fill: string, border: string) => {
    drawPad(ctx, sx, sy, dispW, dispH, z, fill, border);
  };

  const drawCylinderAt = (
    lu: number,
    lv: number,
    elevPx: number,
    rxPx: number,
    ryPx: number,
    heightPx: number,
    bodyCol: string,
    topCol: string,
    conePeakPx = 0
  ): IsoPt => {
    const pt = isoPt(lu, lv, elevPx);
    drawIsoCylinder(ctx, pt.x, pt.y, rxPx, ryPx, heightPx, z, bodyCol, topCol, conePeakPx);
    return pt;
  };

  return {
    ctx,
    sx,
    sy,
    z,
    b,
    def,
    dispW,
    dispH,
    dispDir,
    running,
    animRunning: running && fx.showAnimatedMachinery,
    showParticles: running && fx.showParticlesAndSmoke,
    timeSec,
    outline,
    stationSignalStatus,
    isoPt,
    drawLocalPoly,
    drawLocalBox,
    drawLocalGable,
    drawLocalSawtooth,
    drawLocalPipe,
    drawLocalVentFan,
    drawLocalWallPanel,
    drawLocalCrate,
    drawPadBase,
    drawCylinderAt,
  };
}

export { drawIsoBoxTextured, shadeHex };
