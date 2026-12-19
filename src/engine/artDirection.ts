import type { GraphicsQuality, Tile } from '../types/game';
import { getRenderEffectsConfig } from './stateCache';

export const palette = {
  navy: '#14213D',
  steel: '#374151',
  alloy: '#94A3B8',
  amber: '#FBBF24',
  orange: '#F97316',
  blue: '#38BDF8',
  green: '#22C55E',
  red: '#EF4444',
  gold: '#FACC15',
  white: '#F1F5F9',
  ink: '#101C2C',
  copper: '#BE693E',
  glass: '#235779',
  ceramic: '#DAE4E7',
  asphalt: '#475564',
};

// The legacy battery preset stays available for existing devices.
export const detail = {
  ultra_low: { buildingZoom: 0.30, shadow: 0, grass: 0, plumes: 0, glints: 0, density: 0.75 },
  performance: { buildingZoom: 0.22, shadow: 1, grass: 2, plumes: 1, glints: 0, density: 1 },
  balanced: { buildingZoom: 0.14, shadow: 3, grass: 5, plumes: 3, glints: 1, density: 1.5 },
  high: { buildingZoom: 0.08, shadow: 5, grass: 8, plumes: 5, glints: 2, density: 2 },
  ultra: { buildingZoom: 0.04, shadow: 7, grass: 12, plumes: 7, glints: 3, density: 2.5 },
} satisfies Record<GraphicsQuality, Record<string, number>>;

type Brush = CanvasRenderingContext2D;

export function noise(x: number, y: number, seed = 0) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1013904223);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function polygon(c: Brush, color: string, ...xy: number[]) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  c.closePath();
  c.fill();
}

export function ellipse(c: Brush, color: string, x: number, y: number, rx: number, ry = rx) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

// Baked into terrain chunks. No random calls, tile changes or collision entities.
export function groundCover(c: Brush, t: Tile, sx: number, sy: number, z: number) {
  const count = detail[getRenderEffectsConfig().quality].grass;
  if (!count || t.biome === 'water') return;
  const { x, y } = t;
  const grass = ['grassland', 'forest', 'fertile', 'hill'].includes(t.biome) && !t.regionId;
  const chance = noise(x, y);
  c.save();
  c.translate(sx, sy);
  c.scale(z, z);
  for (let i = 0; i < count; i++) {
    const a = noise(x, y, i * 3 + 1) - 0.5;
    const b = noise(x, y, i * 3 + 2) - 0.5;
    const u = (a - b) * 26,
      v = (a + b) * 13,
      r = noise(x, y, i * 3 + 3);
    const col = r < 0.45 ? '#293C5020' : '#FFF3B328';
    if (i < 2) {
      polygon(
        c,
        r < 0.5 ? '#3047330b' : '#ffe5a00f',
        u - 7,
        v,
        u + 1,
        v - 3,
        u + 10,
        v,
        u + 4,
        v + 2,
        u - 5,
        v + 1
      );
    } else if (grass && r < 0.25) {
      polygon(
        c,
        '#385f428c',
        u - 2,
        v - 2,
        u,
        v - 0.4,
        u + 0.6,
        v - 3,
        u + 1,
        v - 0.8,
        u + 3,
        v - 2,
        u + 1,
        v + 0.6,
        u - 1,
        v + 0.4
      );
      polygon(c, '#d7e98eae', u - 1, v, u - 2, v - 3, u + 0.4, v);
    } else {
      ellipse(c, col, u, v, 1.1 + r, 0.42 + r * 0.4);
    }
  }
  if (grass && chance > 0.922 && count >= 5) {
    // Low shrubs and wildflowers are deliberately smaller than wood deposits.
    ellipse(c, '#283d4266', 3, 1, 8, 2.5);
    for (const [u, v, r] of [
      [-4, -1, 3],
      [0, -2, 4.2],
      [4, 0, 2.4],
    ]) {
      ellipse(c, '#376647', u, v, r, r * 0.75);
      ellipse(c, '#669849', u - 0.5, v - 1, r * 0.84, r * 0.56);
      ellipse(c, '#acce64', u - 1, v - r * 0.5, r * 0.5, r * 0.3);
    }
  } else if (grass && chance < 0.065) {
    for (let i = 0; i < 4; i++)
      ellipse(c, i % 2 ? '#f6d372' : '#f5f8c5', 8 * Math.sin(i * 4), 3 * Math.cos(i * 2), 0.95, 0.7);
  }
  c.restore();
}

export function oreCluster(
  c: Brush,
  x: number,
  y: number,
  z: number,
  dark: string,
  light: string,
  variant: number
) {
  c.save();
  c.translate(x, y);
  c.scale(z, z);
  if (getRenderEffectsConfig().showShadows) ellipse(c, '#18273a55', 2, 2, 17, 6);
  for (let i = 0; i < 6; i++) {
    const u = [3, -8, 9, -2, -12, 6][i] + 4 * noise(i, variant) - 2;
    const v = [-4, -2, 0, 3, 4, 6][i];
    const r = (i < 4 ? 5 : 1.6) * (1 + noise(variant, i, 13) * 0.75);
    c.save();
    c.translate(u, v);
    c.scale(r, r);
    polygon(c, dark, -1, 0, -0.52, -0.96, 0.28, -1.15, 0.88, -0.56, 1, 0.08, 0.2, 0.4, -0.54, 0.23);
    polygon(c, light, -1, 0, -0.52, -0.96, 0.28, -1.15, 0.03, -0.33, -0.54, 0.23);
    polygon(c, '#ffecbd80', -0.52, -0.96, 0.28, -1.15, 0.88, -0.56, 0.03, -0.33);
    polygon(c, '#1c243d66', 0.88, -0.56, 1, 0.08, 0.2, 0.4, 0.03, -0.33);
    polygon(c, '#fff6dba3', -0.52, -0.96, 0.28, -1.15, -0.15, -0.92, -0.6, -0.75);
    c.restore();
  }
  c.restore();
}

// Overlay on a filled wall. The slope follows the local isometric face.
export function wallFinish(
  c: Brush,
  x: number,
  y: number,
  x1: number,
  y1: number,
  h: number,
  z: number,
  material: string
) {
  const fx = getRenderEffectsConfig();
  const depth = detail[fx.quality].glints;
  const w = x1 - x;
  if (!depth || !fx.showBuildingDetails || h < 5 * z || w < 7 * z) return;
  c.save();
  c.transform(1, (y1 - y) / w, 0, 1, x, y);
  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#10193260');
  grad.addColorStop(0.18, '#deeefe18');
  grad.addColorStop(0.7, '#162a4010');
  grad.addColorStop(1, '#0e1e35a6');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  if (material === 'metal' || material === 'glass') {
    const glass = material === 'glass';
    const band = Math.min(w * 0.16, h * 0.45);
    for (let i = 0; i < depth; i++) {
      const u = w * (0.12 + 0.28 * i);
      polygon(c, glass ? '#c5f6ff42' : '#ebf6ff16', u, 0, u + band, 0, u + band * 0.5, h, u - band * 0.5, h);
    }
  }
  c.fillStyle = '#fffbdd70';
  c.fillRect(0, 0, Math.min(w, z), h);
  c.fillRect(0, 0, w, 0.7 * z);
  c.restore();
}
