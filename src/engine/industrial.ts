import type { BuildingDef, BuildingInstance, Direction } from '../types/game';
import { palette as p, detail, ellipse, polygon, wallFinish } from './artDirection';
import { getRenderEffectsConfig } from './stateCache';

type Brush = CanvasRenderingContext2D;
type Finish = readonly [string, string, string];
const steel: Finish = ['#899fb2', '#526b81', '#34455b'];
const white: Finish = ['#eaf3f7', '#cfdae1', '#8193a6'];
const hazard: Finish = ['#ffda63', '#f6a31c', '#bd5b15'];
const brick: Finish = ['#d98a5e', '#b95f42', '#7c3e36'];
const timber: Finish = ['#f5c381', '#c2864c', '#865235'];
const blue: Finish = ['#68cce9', '#217fa2', '#1d506f'];
const graphite: Finish = ['#425367', '#27374b', '#172636'];
const glass: Finish = ['#9de2f7', '#4c9fbe', '#287296'];

function line(c: Brush, col: string, width: number, ...points: number[]) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.strokeStyle = col;
  c.lineWidth = width;
  c.stroke();
}

function bloom(c: Brush, x: number, y: number, r: number, color: string) {
  const { quality } = getRenderEffectsConfig();
  if (!detail[quality].glints) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color + (quality === 'ultra' ? 'b0' : '78'));
  g.addColorStop(1, color + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// Local units are logical pixels. A and B span the two ground axes, H is vertical.
function box(
  c: Brush,
  a: number,
  b: number,
  h: number,
  w: number,
  d: number,
  rise: number,
  mat: Finish,
  ribs = false
) {
  const x = a - b,
    y = (a + b) * 0.5 - h - rise;
  const left = x - d,
    right = x + w,
    mid = x + w - d,
    bottom = y + (w + d) * 0.5;
  polygon(c, mat[1], left, y + d * 0.5, mid, bottom, mid, bottom + rise, left, y + d * 0.5 + rise);
  polygon(c, mat[2], mid, bottom, right, y + w * 0.5, right, y + w * 0.5 + rise, mid, bottom + rise);
  if (ribs) {
    for (let i = 3; i < w - 1; i += 3)
      line(c, '#1c2f482e', 0.9, left + i, y + (i + d) / 2, left + i, y + (i + d) / 2 + rise);
    for (let i = 3; i < d - 1; i += 3)
      line(c, '#14283e33', 0.9, right - i, y + (i + w) / 2, right - i, y + (i + w) / 2 + rise);
    const kind = mat === glass ? 'glass' : 'metal';
    wallFinish(c, left, y + d * 0.5, mid, bottom, rise, 1, kind);
    wallFinish(c, mid, bottom, right, y + w * 0.5, rise, 1, kind);
  }
  polygon(c, mat[0], x, y, right, y + w * 0.5, mid, bottom, left, y + d * 0.5);
  line(c, '#ffffff70', 0.75, left, y + d * 0.5, mid, bottom, right, y + w * 0.5);
  line(c, '#121f3455', 0.8, left, y + d * 0.5 + rise, mid, bottom + rise, right, y + w * 0.5 + rise);
}

// A reusable window wall. Recessed mullions project into a 2:1 plane.
function windows(c: Brush, x: number, y: number, n: number, lit: boolean, sign = 1) {
  c.save();
  c.transform(sign, 0.5, 0, 1, x, y);
  c.fillStyle = p.ink;
  c.fillRect(-1, -1, 5 * n + 1, 8);
  for (let i = 0; i < n; i++) {
    c.fillStyle = lit ? (i % 3 === 0 ? '#ffc95c' : '#f19937') : '#5395ad';
    c.fillRect(i * 5, 0, 4, 6);
    c.fillStyle = lit ? '#fff1a7' : '#9ed0d8';
    c.fillRect(i * 5, 0, 4, 2.4);
    c.fillStyle = '#192e435c';
    c.fillRect(i * 5, 2.5, 4, 0.65);
  }
  c.restore();
}

function stripes(c: Brush, x: number, y: number, n: number) {
  c.save();
  c.transform(1, 0.5, 0, 1, x, y);
  c.fillStyle = p.ink;
  c.fillRect(0, 0, n * 4, 2.7);
  for (let i = 0; i < n; i++)
    polygon(c, p.amber, 4 * i, 2.7, 4 * i + 1.6, 0, 4 * i + 3.8, 0, 4 * i + 2.2, 2.7);
  c.restore();
}

function pipe(c: Brush, ...pts: number[]) {
  line(c, '#402d2a', 4.4, ...pts);
  line(c, p.copper, 3.5, ...pts);
  c.save();
  c.translate(-0.55, -0.7);
  line(c, '#ffc586', 1.1, ...pts);
  c.restore();
}

export function plume(c: Brush, x: number, y: number, z: number, time: number, seed: number) {
  const fx = getRenderEffectsConfig();
  if (!fx.showParticlesAndSmoke) return;
  const n = fx.fewerParticles ? 1 : detail[fx.quality].plumes;
  for (let i = 0; i < n; i++) {
    const a = (time * 0.52 + seed * 0.37 + i / n) % 1;
    const dx = (a * 13 + a * a * 7 + Math.sin(4 * a + seed) * a * 3) * z;
    const dy = (a * 24 + 2) * z;
    const r = (2.6 + a * 6) * z;
    const alpha = Math.sin(a * Math.PI) ** 0.8 * (n > 3 ? 0.23 : 0.36);
    ellipse(c, `rgba(220,230,232,${alpha})`, x + dx, y - dy, r * 1.1, r);
    if (n > 3)
      ellipse(c, `rgba(255,244,218,${alpha})`, x + dx - r * 0.36, y - dy - r * 0.4, r * 0.65, r * 0.67);
  }
}

function stack(c: Brush, x: number, y: number, r: number, h: number) {
  const g = c.createLinearGradient(x - r, 0, x + r, 0);
  for (const [stop, color] of [
    [0, '#374055'],
    [0.25, '#9bafbf'],
    [0.62, '#516880'],
    [1, '#213448'],
  ] as const)
    g.addColorStop(stop, color);
  c.fillStyle = g;
  c.fillRect(x - r, y - h, r * 2, h);
  ellipse(c, '#35465c', x, y, r, r * 0.44);
  for (const offset of [2, 8]) {
    c.fillStyle = offset === 2 ? '#ee713a' : '#ffe6c0';
    c.fillRect(x - r, y - h + offset, r * 2, 3);
    c.fillStyle = '#071b3a55';
    c.fillRect(x + 0.1 * r, y - h + offset, 0.9 * r, 3);
  }
  ellipse(c, p.alloy, x, y - h, r + 1, r * 0.56);
  ellipse(c, p.ink, x, y - h, r - 0.6, r * 0.35);
}

function fan(c: Brush, x: number, y: number, t: number) {
  ellipse(c, '#273749', x, y, 6, 3.5);
  c.save();
  c.translate(x, y);
  c.scale(1, 0.53);
  c.rotate(t * 4);
  for (let i = 0; i < 5; i++) {
    polygon(c, '#c7dee5', 0, 0, 3, -2, 5, 0, 2, 1.3);
    c.rotate((Math.PI * 2) / 5);
  }
  ellipse(c, p.ink, 0, 0, 1.5);
  c.restore();
}

function foundation(c: Brush, x: number, y: number, z: number, w: number, h: number) {
  const fx = getRenderEffectsConfig();
  c.save();
  c.translate(x, y);
  c.scale(z, z);
  c.lineJoin = 'round';
  const u = w * 15.65,
    v = h * 15.65;
  const edge = (dx: number, dy: number, f: number, color: string) => {
    const a = u * f,
      b = v * f;
    polygon(
      c,
      color,
      dx - a + b,
      dy - (a + b) / 2,
      dx + a + b,
      dy + (a - b) / 2,
      dx + a - b,
      dy + (a + b) / 2,
      dx - a - b,
      dy + (b - a) / 2
    );
  };
  if (fx.showShadows) {
    const n = detail[fx.quality].shadow;
    for (let i = n; i >= 1; i--) {
      edge(5 + (10 * i) / n, 5 + (3 * i) / n, 1 + (0.05 * i) / n, `rgba(17,35,47,${0.32 / n})`);
    }
    edge(2, 3, 1.04, '#101f3644');
  }
  edge(0, 2, 1, '#435265');
  edge(0, 0, 1, '#b5bdb9');
  edge(0, 0.3, 0.973, '#859098');
  if (fx.showBuildingDetails && z >= 0.8) {
    for (let i = 1; i < w; i++) {
      const a = i * 31.3 - u;
      line(c, '#37415177', 0.6, a + v, (a - v) / 2, a - v, (a + v) / 2);
    }
    for (let i = 1; i < h; i++) {
      const b = i * 31.3 - v;
      line(c, '#37415177', 0.6, -u - b, (b - u) / 2, u - b, (b + u) / 2);
    }
    line(
      c,
      '#28374688',
      0.8,
      0.78 * u - v,
      0.39 * u + v * 0.5,
      0.78 * u - v + 3,
      0.39 * u + v * 0.5 - 3,
      0.78 * u - v + 7,
      0.39 * u + v * 0.5 - 2
    );
  }
  c.restore();
}

// Dedicated two-tile works. The roof plant, processing yard and facade form one assembly.
export function works(c: Brush, sx: number, sy: number, z: number, b: BuildingInstance, rot: Direction) {
  const fx = getRenderEffectsConfig();
  const running = b.status === 'running';
  const depot = b.defId === 'small_warehouse',
    forge = b.defId === 'tool_workshop';
  const kiln = b.defId === 'furnace',
    iron = b.defId === 'iron_smelter',
    hot = kiln || iron || forge;
  const height = worksHeight(b);
  const shell = kiln ? brick : forge ? steel : iron ? white : depot ? white : timber;
  const trim = depot ? hazard : iron ? blue : forge ? hazard : kiln ? graphite : steel;
  c.save();
  c.translate(sx, sy);
  c.scale(((rot + b.rotation) % 4 >= 2 ? -1 : 1) * z, z);
  c.lineCap = c.lineJoin = 'round';
  box(c, -28, -28, -1, 56, 56, 1, steel);
  box(c, -24, -24, 0, 36, 36, height, shell, true);
  box(c, -25, -25, height, 38, 38, 2, trim);
  if (kiln || iron) {
    box(c, -21, -21, height + 2, 30, 30, 3, graphite);
    box(c, -16, -16, height + 5, 20, 20, 4, steel, true);
    stack(c, -5, -height - 12, 5, iron ? 24 : 17);
    if (iron) stack(c, 10, -height - 8, 3.2, 17);
    pipe(c, 5, -height - 6, 17, -height, 17, -8, 26, -4);
    if (fx.showBuildingDetails) {
      line(c, p.amber, 1, -29, -height - 4, -6, -height + 7.5, 9, -height);
      for (let i = 0; i < 5; i++)
        line(c, p.amber, 1, -29 + i * 5.7, -height - 4 + i * 2.85, -29 + i * 5.7, -height + 1 + i * 2.85);
    }
  } else {
    for (let k = 0; k < 3; k++) {
      const u = -24 + k * 12;
      box(c, u, -24, height + 2, 11.8, 36, 3, steel, true);
      polygon(
        c,
        k % 2 ? '#57758a' : '#476379',
        u + 24,
        (u - 24) / 2 - height - 8,
        u + 36,
        (u - 12) / 2 - height - 5,
        u,
        (u + 24) / 2 - height - 5,
        u - 12,
        (u + 12) / 2 - height - 8
      );
      polygon(
        c,
        '#9fdded',
        u - 12,
        (u + 12) / 2 - height - 8,
        u,
        (u + 24) / 2 - height - 5,
        u - 12,
        (u + 12) / 2 - height - 5
      );
    }
    if (forge) stack(c, 7, -height - 11, 4, 17);
    else if (!depot) pipe(c, 3, -height - 10, 15, -height - 4, 15, -10, 28, -4);
    else {
      box(c, -15, -16, height + 7, 15, 9, 3, white);
    }
  }
  windows(c, -33, -4.5 - height + 3, 6, running);
  windows(c, 33, -4.5 - height + 3, 6, running, -1);
  // Front loading door and safety canopy
  c.save();
  c.transform(1, 0.5, 0, 1, -22, -9);
  c.fillStyle = '#172232';
  c.fillRect(0, 0, 17, 10);
  if (hot && running) {
    c.fillStyle = '#fa651f';
    c.fillRect(2, 3, 13, 7);
    c.fillStyle = '#ffe88a';
    c.fillRect(4, 6, 9, 4);
    bloom(c, 8, 7, 18, '#ff912a');
  } else {
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#52657c' : '#718299';
      c.fillRect(1, i * 1.8, 15, 1.8);
    }
  }
  c.restore();
  stripes(c, -24, -12, 5);
  box(c, -11, 12, 10, 20, 4, 1.5, trim);
  if (forge) {
    // Reciprocating press
    box(c, 15, -8, 0, 10, 11, 4, graphite);
    box(c, 15, -8, 4, 3, 11, 14, steel);
    box(c, 15, -8, 18, 10, 11, 3, hazard);
  } else if (hot) {
    box(c, 15, -15, 0, 9, 16, 10, steel, true);
    pipe(c, 28, -6, 28, -17, 21, -21, 21, -height + 4);
    box(c, 0, 13, 0, 6, 14, 2, graphite);
    if (running) {
      line(c, p.orange, 3, -11, 6, -23, 12);
      line(c, '#fff093', 1.3, -11, 6, -23, 12);
      bloom(c, -18, 10, 10, p.orange);
    }
  } else {
    box(c, 16, -14, 0, 9, 16, depot ? 10 : 17, depot ? trim : steel, true);
  }
  if (fx.showBuildingDetails) {
    for (const [x, y] of [
      [-21, 16],
      [11, 14],
    ]) {
      box(c, x, y, 0, 10, 9, 1.5, timber);
      box(c, x + 1, y + 1, 1.5, 8, 7, 5, depot ? hazard : timber, true);
      box(c, x + 4, y + 1, 6.5, 1.7, 7, 0.2, white);
    }
    stripes(c, -15, 18, 5);
    for (const x of [-40, -8, 20]) {
      line(c, p.ink, 1.6, x, 7 + x * 0.28, x, x * 0.28 + 2);
      ellipse(c, p.amber, x, x * 0.28 + 2, 1.2);
    }
  }
  c.restore();
  return sy - (height + (hot ? 43 : 32)) * z;
}

// Small facilities, utilities and farms keep their original silhouettes.
// Their service cabinet grows in stages, inside the existing footprint.
export function serviceCabinet(c: Brush, b: BuildingInstance, w: number, h: number, assembly: number) {
  const n = b.level;
  if (n < 2) return;
  const a = 12 * w - 9,
    d = 12 * h - 5,
    rise = 3 + n * 1.6;
  c.translate(0, -(1 - assembly) * 13);
  box(c, a, d, 0, 10, 6, rise, n >= 4 ? white : steel, true);
  box(c, a - 0.5, d - 0.5, rise, 11, 7, 1.3, n === 5 ? hazard : graphite);
  const x = a - d - 5,
    y = (a + d) * 0.5 + 5 - rise;
  if (n >= 3) {
    c.save();
    c.transform(1, 0.5, 0, 1, x, y);
    c.fillStyle = p.ink;
    c.fillRect(0, 0, 8, 4);
    c.fillStyle = b.status === 'running' ? p.green : p.alloy;
    for (let i = 0; i < n - 1; i++) c.fillRect(1 + 1.8 * i, 1, 1, 2);
    c.restore();
  }
  if (n >= 4) {
    line(c, p.steel, 1.6, x + 6, y - 2, x + 6, y - 11);
    ellipse(c, n === 5 ? p.gold : p.blue, x + 6, y - 11, 1.65);
  }
  if (n === 5) box(c, a - 9, d, 0, 8, 5, 6, blue, true);
}

// Composite the static rear layer once per footprint, material and level.
// A bounded cache keeps repeated industrial tiles cheap even during production.
type RearLayer = { canvas: HTMLCanvasElement; pivotX: number; pivotY: number };
const rearLayers = new Map<string, RearLayer>();
export function drawRearLayer(
  c: Brush,
  x: number,
  y: number,
  z: number,
  b: BuildingInstance,
  def: BuildingDef,
  w: number,
  h: number,
  assembly: number
) {
  function draw(target: Brush, sx: number, sy: number, scale: number) {
    foundation(target, sx, sy, scale, w, h);
    target.save();
    target.translate(sx, sy);
    target.scale(scale, scale);
    target.translate(0, -(1 - assembly) * 30);
    serviceWing(target, b, def, w, h);
    target.restore();
  }
  if (assembly < 1 || b.level < 2 || typeof document === 'undefined') {
    draw(c, x, y, z);
    return;
  }
  const fx = getRenderEffectsConfig();
  const scale = z > 1.55 ? 2 : 1.5;
  const key = [
    w,
    h,
    def.category === 'storage',
    b.level,
    b.status === 'running',
    fx.quality,
    fx.showBuildingDetails,
    fx.showShadows,
    scale,
  ].join('|');
  let layer = rearLayers.get(key);
  if (!layer) {
    const canvas = document.createElement('canvas');
    const pivotX = (16 * (w + h) + 22) * scale;
    const pivotY = (8 * (w + h) + 76) * scale;
    canvas.width = Math.ceil(2 * pivotX);
    canvas.height = Math.ceil(pivotY + (8 * (w + h) + 15) * scale);
    const target = canvas.getContext('2d');
    if (!target) {
      draw(c, x, y, z);
      return;
    }
    draw(target, pivotX, pivotY, scale);
    layer = { canvas, pivotX, pivotY };
    if (rearLayers.size >= 32) rearLayers.delete(rearLayers.keys().next().value!);
    rearLayers.set(key, layer);
  }
  const f = z / scale;
  c.drawImage(
    layer.canvas,
    x - layer.pivotX * f,
    y - layer.pivotY * f,
    layer.canvas.width * f,
    layer.canvas.height * f
  );
}

// Upgraded service wing sits behind the original silhouette. Its footprint is
// inset from the existing pad. The loading apron below is drawn in front.
function serviceWing(c: Brush, b: BuildingInstance, def: BuildingDef, w: number, h: number) {
  const { level } = b;
  if (level < 2) return;
  const a = -w * 14,
    b0 = -h * 14;
  const lit = b.status === 'running',
    modern = level >= 4;
  const height = wingHeights[level];
  const width = Math.min(w * 22, level === 5 ? 49 : 29);
  box(c, a, b0, 0, width, 15, height, modern ? glass : steel, true);
  box(c, a - 1, b0 - 1, height, width + 2, 17, 2, modern ? white : hazard);
  const left = a - b0 - 15,
    roof = (a + b0 + 15) * 0.5 - height;
  const depot = def.category === 'storage';
  if (getRenderEffectsConfig().showBuildingDetails) {
    // Recessed gallery, roof access and separate plant room.
    windows(c, left + 4, roof + 6, Math.floor((width - 8) / 5), lit);
    if (modern) windows(c, left + 4, roof + 16, Math.floor((width - 8) / 5), lit);
    for (const dx of [0, 4])
      line(c, p.ink, 1.3, left + dx, roof + dx * 0.5 - 5, left + dx, roof + dx * 0.5 + 23);
    for (let j = 0; j < 7; j++) line(c, p.amber, 0.9, left, roof + j * 4 - 4, left + 4, roof + j * 4 - 2);
    if (level === 5) {
      // Raised logistics gallery, tied into the tower by a glazed bridge.
      box(c, a + width - 6, b0 + 3, height + 1, 5, 9, 10, white, true);
      box(c, a + width - 7, b0 + 2, height + 11, 7, 11, 1.6, hazard);
      pipe(
        c,
        left + width - 6,
        roof + width * 0.5 + 20,
        left + width - 6,
        roof + width * 0.5 - 5,
        left + width + 1,
        roof + width * 0.5 - 9
      );
      line(c, p.ink, 1, left + 17, roof + 6, left + 17, roof + 1, left + 32, roof + 8, left + 32, roof + 14);
      line(c, p.amber, 1.4, left + 17, roof + 1, left + 32, roof + 8);
    }
  }
  if (level === 2 && depot) {
    box(c, a + 4, b0 + 2, height + 2, 18, 11, 5, white, true);
    box(c, a + 6, b0 + 3, height + 7, 14, 9, 1, blue);
  } else if (level === 2) {
    stack(c, a - b0 + 7, a * 0.5 + b0 * 0.5 + 9 - height, 3.8, 16);
  } else {
    box(c, a + 2, b0 + 2, height + 2, 14, 11, 4, graphite);

    if (modern) {
      box(c, a + 17, b0 + 2, height + 2, width - 19, 10, 2, blue);
      line(
        c,
        lit ? '#94ffed' : p.blue,
        1.4,
        a - b0 - 15,
        (a + b0 + 15) * 0.5 - height,
        a - b0 - 15 + width,
        (a + b0 + 15 + width) * 0.5 - height
      );
    }
    if (level === 5) {
      const offset = Math.min(h * 16, 32);
      box(c, a + 1, b0 + offset, 0, 13, 13, 37, white, true);
      box(c, a, b0 + offset - 1, 36, 15, 15, 4, hazard);
      box(c, a + 3, b0 + 12, 29, 9, offset - 11, 6, glass, true);
      for (const dx of [0, 6]) {
        const x = a - b0 - offset + dx;
        line(c, p.steel, 1.5, x, (a + b0 + offset) * 0.5 - 32, x, (a + b0 + offset) * 0.5 - 52 + dx);
        ellipse(c, lit ? p.gold : p.alloy, x, (a + b0 + offset) * 0.5 - 52 + dx, 1.6);
      }
    }
  }
}

function arm(c: Brush, x: number, y: number, phase: number, advanced: boolean) {
  const u = Math.cos(phase * Math.PI * 2);
  const reach = 10 * u,
    drop = u * u * 6;
  const ex = x - 4 + reach * 0.35,
    ey = y - 17 + drop * 0.5;
  const gx = x + reach,
    gy = y - 12 + drop;
  for (const [w, col] of [
    [5, p.ink],
    [3, advanced ? p.ceramic : p.orange],
  ] as const) {
    line(c, col, w, x, y, ex, ey, gx, gy);
  }
  for (const [hx, hy] of [
    [ex, ey],
    [x, y],
  ]) {
    ellipse(c, p.ink, hx, hy, 3.6);
    ellipse(c, p.alloy, hx, hy, 2.1);
    ellipse(c, p.ink, hx, hy, 1);
  }
  line(c, p.ink, 1.5, gx - 2, gy + 4, gx - 2, gy, gx + 2, gy, gx + 2, gy + 4);
}

function hasMachinery(def: BuildingDef) {
  return ['manufacturing', 'processing', 'extraction'].includes(def.category);
}

export function usesServiceWing(def: BuildingDef) {
  return (
    def.width > 1 &&
    def.height > 1 &&
    !def.requiresWaterShore &&
    (hasMachinery(def) || def.category === 'storage')
  );
}

export function apron(c: Brush, b: BuildingInstance, def: BuildingDef, w: number, h: number) {
  const fx = getRenderEffectsConfig();
  const running = b.status === 'running',
    level = b.level;
  const machine = hasMachinery(def);
  const scale = Math.min(1, Math.min(w, h) * 0.55);
  const a = (w * 14 - 16 * scale) / scale,
    d = (h * 14 - 8 * scale) / scale;
  c.scale(scale, scale);
  if (level >= 2) {
    box(c, a - 4, d, 0, 20, 8, level >= 4 ? 11 : 7, level >= 4 ? glass : steel, true);
    const top = level >= 4 ? 11 : 7;
    box(c, a - 4, d, top, 20, 8, 1.5, level === 5 ? hazard : level === 4 ? white : graphite);
    if (!machine && level >= 3) {
      box(c, a - 3, d + 1, top + 2, 11, 6, 5, level >= 4 ? glass : blue, true);
    }
    stripes(c, a - d - 12, (a + d + 4) * 0.5 - top, 5);
    if (level >= 4)
      line(
        c,
        running ? '#7bfff5' : '#5194bb',
        1.8,
        a - d - 12,
        (a + d + 4) * 0.5 - 5,
        a - d + 8,
        (a + d + 24) * 0.5 - 5
      );
    if (level === 5) box(c, a - 23, d - 1, 0, 17, 8, 12, white, true);
  }
  if (!machine && def.category !== 'storage' && level < 2) return;
  const x = a - d + 15,
    y = (a + d) * 0.5 + 8;
  const lamp = running
    ? p.green
    : b.status === 'idle'
      ? p.alloy
      : b.status === 'missing_input'
        ? p.amber
        : p.red;
  line(c, p.ink, 2, x, y, x, y - 10);
  if (running && fx.showBuildingDetails) bloom(c, x, y - 10, 6, lamp);
  ellipse(c, p.ink, x, y - 10, 2.6);
  ellipse(c, lamp, x, y - 10, 1.8);
}

export const newWorkshops = new Set([
  'iron_smelter',
  'tool_workshop',
  'small_warehouse',
  'furnace',
  'furniture_factory',
]);
const wingHeights = [0, 0, 27, 36, 44, 55];
function worksHeight(b: BuildingInstance) {
  return (
    (b.defId === 'small_warehouse' ? 19 : b.defId === 'furnace' ? 16 : 21) + Math.min(b.level - 1, 3) * 2
  );
}

// This pass contains only moving parts. Static architecture can share a sprite
// between multiple factories with independent work cycles and staff.
export function drawEquipment(
  c: Brush,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  def: BuildingDef,
  rot: Direction,
  phase: number,
  t: number,
  assembly = 1
) {
  const fx = getRenderEffectsConfig();
  const running = b.status === 'running',
    level = b.level;
  const machine = hasMachinery(def);
  const w = (rot + b.rotation) % 2 ? def.height : def.width;
  const h = (rot + b.rotation) % 2 ? def.width : def.height;
  const motor = running && fx.showAnimatedMachinery ? t : 0;
  c.save();
  c.translate(sx, sy);
  c.scale(z, z);
  c.lineCap = c.lineJoin = 'round';
  if (level > 1 && usesServiceWing(def)) {
    const x = 14 * (h - w),
      y = -7 * (w + h) - wingHeights[level] - (1 - assembly) * 30;
    if (level === 2 && running && def.category !== 'storage') plume(c, x + 7, y - 7, 1, t, b.y);
    if (level >= 3) fan(c, x + 1, y + 2, motor);
  }
  if (newWorkshops.has(b.defId)) {
    c.save();
    if ((rot + b.rotation) % 4 >= 2) c.scale(-1, 1);
    const height = worksHeight(b);
    if (b.defId === 'small_warehouse') fan(c, 4, -height - 20, motor);
    if (b.defId === 'furniture_factory') fan(c, 26, -10, motor);
    if (b.defId === 'tool_workshop') {
      box(c, 20, -6, 5 + 4 * (1 + Math.cos(motor * 3)), 4, 7, 5, white);
      if (running) plume(c, 7, -height - 28, 1, t, b.x);
    }
    if (running && b.defId === 'furnace') plume(c, -5, -height - 29, 1, t, b.x);
    if (running && b.defId === 'iron_smelter') {
      plume(c, -5, -height - 36, 1, t, b.x);
      plume(c, 10, -height - 25, 1, t + 0.3, b.y);
    }
    c.restore();
  }
  const scale = Math.min(1, Math.min(w, h) * 0.55);
  const a = (w * 14 - 16 * scale) / scale,
    d = (h * 14 - 8 * scale) / scale;
  c.translate(0, -(1 - assembly) * 15);
  c.scale(scale, scale);
  if (machine && level >= 3)
    arm(
      c,
      a - d + 2,
      (a + d) * 0.5 - (level >= 4 ? 11 : 7) + 2,
      fx.showAnimatedMachinery ? phase : 0.12,
      level >= 4
    );
  if (fx.showBuildingDetails && machine && b.assignedWorkers > 0 && fx.showCouriers && w >= 2 && h >= 2) {
    const cycle = fx.showAmbientAnimations ? (t * 0.25 + b.x * 0.13) % 1 : 0;
    const walking = cycle < 0.5 || cycle > 0.75;
    const stride = walking ? Math.sin(cycle * 40) : 0;
    const u =
      a -
      d -
      22 +
      (cycle < 0.5
        ? Math.cos(cycle * 2 * Math.PI) * 4
        : cycle > 0.75
          ? -Math.cos((cycle - 0.75) * 4 * Math.PI) * 4
          : -4);
    const v = (a + d) * 0.5 + 5 + (u - a + d + 22) * 0.5;
    line(c, p.ink, 1.6, u - 1.3 - stride, v, u, v - 4, u + 1.3 + stride, v);
    line(c, p.orange, 4, u, v - 4, u, v - 7);
    line(c, p.white, 0.9, u - 1.7, v - 5, u + 1.7, v - 5);
    const lift = !walking && running && fx.showAmbientAnimations ? Math.sin(phase * Math.PI * 4) * 1.6 : 0;
    line(c, p.ink, 1.35, u + 1, v - 7, u + 3, v - 6 + lift, u + 4, v - 8 + lift);
    ellipse(c, '#f3bf85', u, v - 9, 1.8, 2);
    ellipse(c, p.amber, u, v - 10, 2.4, 1.45);
    line(c, '#ffde82', 1, u - 2, v - 10, u + 2.7, v - 10);
  }
  c.restore();
}
