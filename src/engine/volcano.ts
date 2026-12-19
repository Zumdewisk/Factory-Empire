import { noise } from './artDirection';
import { shadeHex } from './buildingRenderer';

type Point = [number, number];
type Face = { color: string; points: Point[] };
const faces: Face[] = [];
function face(color: string, ...points: Point[]) {
  faces.push({ color, points });
}

// Coordinates in a projected eight-tile cone. Share the silhouette with picking.
const steps = 24;
function ring(width: number, height: number, y: number, roughness: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = i * Math.PI * 2 / steps;
    const r = 1 + (noise(i % steps, y) - .5) * roughness;
    return [Math.cos(a) * width * r, y + Math.sin(a) * height * r];
  });
}
const foot = ring(363, 181, 0, .08);
const lower = ring(244, 117, -125, .19);
const upper = ring(151, 74, -286, .14);
const rim = ring(112, 55, -404, .14);
const inside = ring(91, 43, -404, .06);
const pool = ring(84, 34, -395, .05);
const outline = [...foot.slice(0, 13), lower[12], upper[12], ...rim.slice(12), upper[0], lower[0]];
face('#473e45', ...outline);
function rock(bottom: Point[], top: Point[], color: string) {
  for (let i = 0; i < steps / 2; i++) {
    const light = (i - 6) * 5 + noise(i, bottom[0][1]) * 28 - 14;
    face(shadeHex(color, light), bottom[i], bottom[i+1], top[i]);
    face(shadeHex(color, light + 14), top[i], bottom[i+1], top[i+1]);
  }
}
rock(foot, lower, '#534c4b');
rock(lower, upper, '#453f48');
rock(upper, rim, '#5e4546');

// Broken basalt ridges and glowing channels running down the near slope.
for (let i = 1; i < 12; i++) {
  const [x,y] = lower[i], [u,v] = upper[i];
  face('#221f3044', [x-8,y+12], [u,v-14], [x+14,y], foot[i]);
}
function flow(path: Point[], size: number, color: string) {
  const bank = (sign: number) => path.map(([x,y],i): Point =>
    [x + sign * size * (1 - i / (path.length - 1)), y]);
  face(color, ...bank(1), ...bank(-1).reverse());
}
for (const path of [
  [rim[4], [63,-309], [92,-257], [93,-224], [125,-185], [143,-113], [182,-70], [194,1], [244,55]],
  [rim[8], [-68,-330], [-62,-283], [-97,-235], [-107,-183], [-139,-146], [-163,-69]],
  [[125,-185], [114,-139], [84,-95], [80,-24]],
] as Point[][]) {
  flow(path, 19, '#ea421944');
  flow(path, 10, '#ff5317');
  flow(path, 4, '#ffca42');
}
face('#281d29', ...rim);
for (let i = 0; i < steps; i++) {
  face(i < 12 ? '#936050' : '#c5754d', rim[i], rim[i+1], inside[i+1], inside[i]);
  if (i >= 12) face(i % 2 ? '#7b3128' : '#a83d25', inside[i], inside[i+1], pool[i+1], pool[i]);
}
face('#ff5114', ...pool);
face('#ff9916', ...ring(73, 27, -394, .15));
face('#ffda50', ...ring(53, 19, -394, .32));
for (let i = 0; i < 18; i++) {
  const x = noise(i, 3) * 108 - 54, y = noise(i, 7) * 30 - 409;
  face(i % 3 ? '#fff793' : '#e35b14', [x-7,y], [x,y-3], [x+9,y+1], [x+1,y+3]);
}

export const coneScale = (radius: number, zoom: number) => radius * zoom / 8;

export function hitsCone(x: number, y: number, scale: number) {
  x /= scale;
  y /= scale;
  let hit = false;
  for (let i = 0; i < outline.length; i++) {
    const [a,b] = outline[i], [u,v] = outline[(i+1) % outline.length];
    if ((b > y) !== (v > y) && x < a + (u-a) * (y-b) / (v-b)) hit = !hit;
  }
  return hit;
}

export function drawCone(c: CanvasRenderingContext2D, x: number, y: number, scale: number, time: number, particles = 16) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  for (const {color, points} of faces) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
    c.fill();
  }
  const glow = c.createRadialGradient(0,-400,12,0,-400,164);
  glow.addColorStop(0, 'rgba(255,157,24,' + (.47 + .13 * Math.sin(time * 2)) + ')');
  glow.addColorStop(1, 'rgba(255,54,0,0)');
  c.fillStyle = glow;
  c.fillRect(-165,-565,330,330);
  for (let i = 0; i < particles; i++) {
    const t = (time * .45 + noise(i, 19)) % 1;
    c.globalAlpha = 1 - t;
    c.fillStyle = '#ffac28';
    c.fillRect((noise(i, 1)-.5)*130 + Math.sin(i+t*6)*12, -401-t*102, 4, 6);
  }
  c.restore();
}
