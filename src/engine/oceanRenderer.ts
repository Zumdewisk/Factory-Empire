import { coneScale, drawCone, hitsCone } from './volcano';
import { railPosition, isTrack, isStation } from './tropicalRail';
import { BUILDINGS } from '../data/buildings';
import { getLayoutCache, getLayoutRevision } from './stateCache';
import { detail, noise } from './artDirection';
import { biomeTopColor, drawOverviewBuildings, gridToScreen } from './renderer';
import { getExpansionOreItem, isExpansionDeposit } from './landExpansion';
import { getEffectiveTileElevation } from './placement';
import { drawIsoBoxTextured, drawIsoCylinder, shadeHex } from './buildingRenderer';
import { ocean, terrain, position, type Point } from './maritime';
import { sites } from '../data/maritime';
import { ITEMS } from '../data/items';
import type { GameState, CameraState, GraphicsQuality } from '../types/game';

type Context = CanvasRenderingContext2D;
const layers = new WeakMap<GameState, { key: string; canvas: HTMLCanvasElement }>();
function poly(c: Context, color: string, ...p: number[]) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fill();
}
function box(c: Context, x: number, y: number, w: number, h: number, height: number, color: string) {
  drawIsoBoxTextured(c, {
    cx: x,
    cy: y,
    wTiles: w,
    hTiles: h,
    heightPx: height,
    z: 1,
    topCol: color,
    leftCol: shadeHex(color, -25),
    rightCol: shadeHex(color, -44),
    noShadow: true,
  });
}
function crane(c: Context, x: number, y: number, t: number) {
  box(c, x, y, 0.095, 0.095, 29, '#ffc460');
  poly(c, '#f1a33a', x - 8, y - 28, x + 19, y - 38, x + 19, y - 35, x - 8, y - 24);
  c.strokeStyle = '#273644';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(x + 17, y - 36);
  c.lineTo(x + 17, y - 23 + 4 * Math.sin(t));
  c.stroke();
}
function palm(c: Context) {
  poly(c, '#815332', -3, 1, 1, -20, 3, -20, 1, 2);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      x = Math.cos(a) * 13,
      y = Math.sin(a) * 8;
    poly(
      c,
      i % 2 ? '#196249' : '#58a352',
      1,
      -19,
      x * 0.6,
      -24 + y * 0.5,
      x,
      -16 + y,
      x * 0.5,
      -18 + y * 0.4,
    );
  }
}
export const OVERVIEW_ZOOM = 0.36;

// Keep both resolutions in world coordinates. Crossing a zoom threshold
// reuses the previous surface instead of repainting every tile during a gesture.
const TILE_PIXELS = 6;
const texturedMaps = new WeakMap<GameState, {
  canvas: HTMLCanvasElement;
  terrain: number;
  exhausted: number;
}>();

const oreColors = {
  stone: '#b3b6a9', iron: '#aa7054', coal: '#323941', copper: '#c6884f',
  sand: '#efd49b', clay: '#ad5a43', oil: '#282536', rare: '#b478dc',
};

// Small clusters with a shaded side stay legible even when the island is only
// a few hundred pixels wide. Use the same seed at every zoom and rotation.
function cluster(ctx: Context, x: number, y: number, color: string, tree = false) {
  const u = x * TILE_PIXELS + Math.floor(noise(x, y) * 3);
  const v = y * TILE_PIXELS + Math.floor(noise(y, x, 3) * 3);
  ctx.fillStyle = tree ? '#174a37' : '#423b42';
  ctx.fillRect(u, v + 1, 4, 3);
  ctx.fillStyle = color;
  ctx.fillRect(u, v, 3, 3);
  ctx.fillStyle = tree ? '#73aa52' : '#fff3ce';
  ctx.fillRect(u, v, 2, 1);
}

function texturedOverview(s: GameState, owner: Document) {
  const cached = texturedMaps.get(s);
  const terrain = s.terrainRevision ?? 0;
  const depleted = s.maritime?.depleted ?? {};
  const exhausted = Object.values(depleted).filter(n => n >= 50000).length;
  if (cached && cached.terrain === terrain && cached.exhausted === exhausted) return cached.canvas;

  const map = ocean(s);
  const canvas = cached?.canvas ?? owner.createElement('canvas');
  const size = TILE_PIXELS;
  canvas.width = map.width * size;
  canvas.height = Math.max(s.height, map.height) * size;
  const ctx = canvas.getContext('2d')!;
  for (const tile of s.tiles) {
    const { x, y, biome, deposit } = tile;
    const u = x * size, v = y * size;
    if (biome === 'water') {
      const coast = (x > 0 && s.tiles[y*s.width+x-1].biome !== 'water') ||
        (x+1 < s.width && s.tiles[y*s.width+x+1].biome !== 'water') ||
        (y > 0 && s.tiles[(y-1)*s.width+x].biome !== 'water') ||
        (y+1 < s.height && s.tiles[(y+1)*s.width+x].biome !== 'water');
      if (coast) {
        ctx.fillStyle = '#3b99ad';
        ctx.fillRect(u, v, size, size);
      }
      continue;
    }
    ctx.fillStyle = biomeTopColor(tile, 0, true);
    ctx.fillRect(u, v, size, size);
    const north = s.tiles[(y - 1) * s.width + x];
    if (north && tile.elevation !== north.elevation) {
      ctx.fillStyle = tile.elevation > north.elevation ? '#fff1be66' : '#21333966';
      ctx.fillRect(u, v, size, 1);
    }
    if (deposit && deposit !== 'wood' && tile.depositAmount > 0) {
      const color = isExpansionDeposit(deposit) ? ITEMS[getExpansionOreItem(deposit)].color : oreColors[deposit];
      cluster(ctx, x, y, color);
    } else if (biome === 'forest' || deposit === 'wood') {
      cluster(ctx, x, y, '#336f41', true);
    }
  }

  map.rows.forEach(({ west, east }, y) => {
    if (west > east) return;
    const v = y * size;
    for (const [i, color] of ['', '#50c6b8', '#35afae', '#299ca7', '#21869e', '#217692'].entries()) {
      if (!i) continue;
      ctx.fillStyle = color;
      ctx.fillRect((west - i) * size, v, size, size);
      ctx.fillRect((east + i) * size, v, size, size);
    }
    for (let x = west; x <= east; x++) {
      const resource = map.deposits[y][x - west];
      ctx.fillStyle = tropicalGround(x, y, west, east, resource);
      ctx.fillRect(x * size, v, size, size);
      if (!resource || (depleted[x + ',' + y] ?? 0) >= 50000) continue;
      if (resource === 'mahogany') cluster(ctx, x, y, '#287548', true);
      else cluster(ctx, x, y, ITEMS[resource].color);
    }
  });
  texturedMaps.set(s, { canvas, terrain, exhausted });
  return canvas;
}

// Keep transport networks visible underneath the models without rebuilding
// the terrain every time the player places a road or conveyor.
const networks = new WeakMap<GameState, { revision: number; canvas?: HTMLCanvasElement }>();
function networkOverview(s: GameState, owner: Document) {
  const layout = getLayoutCache(s);
  const cached = networks.get(s);
  if (cached?.revision === layout.rev) return cached.canvas;
  let canvas: HTMLCanvasElement | undefined;
  let ctx: Context | undefined;
  for (const b of layout.all) {
    const def = BUILDINGS[b.defId];
    if (!def || !(def.isRoad || def.isBelt || def.isRail || def.isPlatform || def.isPowerLine || def.isWaterPipe)) continue;
    if (!ctx) {
      canvas = cached?.canvas ?? owner.createElement('canvas');
      canvas.width = s.width;
      canvas.height = s.height;
      ctx = canvas.getContext('2d')!;
    }
    ctx.fillStyle = def.isBelt ? '#c99643' : def.isWaterPipe ? '#4994ba' : '#606473';
    ctx.fillRect(b.x, b.y, 1, 1);
  }
  networks.set(s, { revision: layout.rev, canvas });
  return canvas;
}

function tropicalGround(x: number, y: number, west: number, east: number, resource: string | null) {
  if (Math.min(x - west, east - x) < 3) return '#ecc98d';
  if (resource === 'volcanic_crystal') return '#724946';
  if (resource === 'mahogany') return '#398854';
  return (x * 7 + y * 13) % 5 ? '#72ad61' : '#7fb95f';
}

const overviewCache = new WeakMap<GameState, {
  canvas: HTMLCanvasElement;
  layout: number;
  terrain: number;
}>();

function overview(s: GameState, owner: Document) {
  const layout = getLayoutRevision(s);
  const terrain = s.terrainRevision ?? 0;
  const cached = overviewCache.get(s);
  if (cached && cached.layout === layout && cached.terrain === terrain) return cached.canvas;

  const map = ocean(s);
  const canvas = cached?.canvas ?? owner.createElement('canvas');
  canvas.width = map.width;
  canvas.height = Math.max(s.height, map.height);
  const ctx = canvas.getContext('2d')!;
  for (const tile of s.tiles) {
    if (tile.biome === 'water') continue;
    ctx.fillStyle = tile.buildingId ? '#ffc069' : tile.biome === 'forest' ? '#477154' : '#899655';
    ctx.fillRect(tile.x, tile.y, 1, 1);
  }
  map.rows.forEach(({ west, east }, y) => {
    if (west > east) return;
    ctx.fillStyle = '#35afae';
    ctx.fillRect(west - 3, y, east - west + 7, 1);
    for (let x = west; x <= east; x++) {
      const r = map.deposits[y][x - west];
      ctx.fillStyle = Math.min(x - west, east - x) < 3 ? '#dcbc76'
        : r === 'volcanic_crystal' ? '#874f46'
        : r === 'mahogany' ? '#298054' : r ? '#7c9580' : '#72b069';
      ctx.fillRect(x, y, 1, 1);
    }
  });
  overviewCache.set(s, { canvas, layout, terrain });
  return canvas;
}

export function drawOcean(
  c: Context,
  s: GameState,
  cam: CameraState,
  w: number,
  h: number,
  selected: Point | null,
  planning: boolean,
  reduced: boolean,
  language = 'en',
  quality: GraphicsQuality = 'balanced',
  settings: Partial<import('../types/game').GameSettings> = {},
) {
  if (w < 1 || h < 1) return;
  const showDetails = cam.zoom >= detail[quality].detailZoom;
  const map = ocean(s),
    m = s.maritime,
    z = cam.zoom,
    t = reduced ? 0 : s.simTimeSec;
  const machineryTime = settings.showAnimatedMachinery === false ? 0 : t;
  if (z >= OVERVIEW_ZOOM && cam.x - (w / 64 + h / 32 + 4) / z > s.width) {
    c.lineWidth = 1;
    c.strokeStyle = '#75c7cf55';
    c.beginPath();
    for (let i = 0; i < 100; i++) {
      const x = (i * 167.3 + t * 4) % w,
        y = (i * 97.7) % h;
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 6, y + 2 * Math.sin(i + t), x + 14, y - 1);
    }
    c.stroke();
  }
  const project = (x: number, y: number, e = 3) => gridToScreen(x, y, e, cam, s, w, h);
  const radius = Math.ceil((w / 64 + h / 32 + 4) / z);
  if (z < OVERVIEW_ZOOM) {
    const origin = project(-0.5, -0.5);
    const right = project(0.5, -0.5);
    const down = project(-0.5, 0.5);
    c.save();
    c.transform(right.sx - origin.sx, right.sy - origin.sy,
      down.sx - origin.sx, down.sy - origin.sy, origin.sx, origin.sy);
    const owner = c.canvas.ownerDocument;
    c.imageSmoothingEnabled = showDetails || z < 0.05;
    if (showDetails) {
      const surface = texturedOverview(s, owner);
      c.drawImage(surface, 0, 0, surface.width / TILE_PIXELS, surface.height / TILE_PIXELS);
      const network = networkOverview(s, owner);
      if (network) {
        c.imageSmoothingEnabled = false;
        c.drawImage(network, 0, 0);
      }
    } else {
      c.drawImage(overview(s, owner), 0, 0);
    }
    c.restore();
    if (showDetails) drawOverviewBuildings(c, s, cam, w, h, quality, settings);
  } else if (cam.x + radius >= map.x - 16) {
    const key = [
      w,
      h,
      cam.x,
      cam.y,
      z,
      cam.rotation,
      planning,
      selected?.x,
      selected?.y,
      m?.owned.length ?? 0,
      m?.buildings.length ?? 0,
      m?.buildings.at(-1)?.id,
      Object.values(m?.depleted ?? {}).filter((n) => n >= 49995).length,
    ].join('/');
    const layer = layers.get(s) ?? { key: '', canvas: document.createElement('canvas') };
    if (layer.key !== key) {
      layers.set(s, layer);
      layer.key = key;
      layer.canvas.width = w;
      layer.canvas.height = h;
      const c = layer.canvas.getContext('2d')!;
      const trees: (Point & { seed: number })[] = [];
      const occupied = new Set(m?.buildings.map((b) => b.y * map.width + b.x));
      // Shallows fade into the ocean beyond the coastal shelf.
      for (
        let y = Math.max(0, Math.floor(cam.y - radius));
        y <= Math.min(map.height - 1, cam.y + radius);
        y++
      ) {
        const row = map.rows[y];
        for (let i = 1; i <= 5; i++)
          for (const x of [row.west - i, row.east + i]) {
            const { sx, sy } = project(x, y);
            const a = 32 * z + 1,
              b = 16 * z + 1;
            poly(
              c,
              ['', '#50c6b8', '#35afae', '#299ca7', '#21869e', '#217692'][i],
              sx - a,
              sy,
              sx,
              sy - b,
              sx + a,
              sy,
              sx,
              sy + b,
            );
            if (i === 1 && z > 0.42) {
              c.strokeStyle = '#c1ffea99';
              c.lineWidth = z;
              c.beginPath();
              c.moveTo(sx - 8 * z, sy);
              c.lineTo(sx + 8 * z, sy + z * Math.sin(t + y));
              c.stroke();
            }
          }
      }
      for (
        let y = Math.max(0, Math.floor(cam.y - radius));
        y <= Math.min(map.height - 1, cam.y + radius);
        y++
      ) {
        const row = map.rows[y];
        for (
          let x = Math.max(row.west, Math.floor(cam.x - radius));
          x <= Math.min(row.east, cam.x + radius);
          x++
        ) {
          const { sx, sy } = project(x, y);
          if (sx < -40 * z || sx > w + 40 * z || sy < -20 * z || sy > h + 60 * z) continue;
          const cell = terrain(s, x, y)!,
            r = cell.resource;
          const color = tropicalGround(x, y, row.west, row.east, r);
          const a = 32 * z + 0.6,
            b = 16 * z + 0.5;
          poly(
            c,
            cell.owned ? color : shadeHex(color, -32),
            sx - a,
            sy,
            sx,
            sy - b,
            sx + a,
            sy,
            sx,
            sy + b,
          );
          if (planning || (selected?.x === x && selected.y === y)) {
            c.strokeStyle =
              selected?.x === x && selected.y === y ? 'white' : cell.owned ? '#f8dc9677' : '#16223550';
            c.stroke();
          }
          if (r && cell.left > 0 && !occupied.has(y * map.width + x)) {
            if (r === 'mahogany') {
              if ((x * 13 + y * 7) % 5 !== 0)
                trees.push({
                  seed: x * 37 + y * 23,
                  x: sx + Math.sin(x * y) * 7 * z,
                  y: sy + Math.cos(x * 7 + y) * 4 * z,
                });
              continue;
            }
            c.save();
            c.translate(sx, sy);
            c.scale(z, z);
            for (let i = -1; i <= 1; i++) {
              const u = i * 8,
                l = (i ? 7 : 13) * (r === 'volcanic_crystal' ? 1.65 : 1);
              poly(c, ITEMS[r].color, u - 6, 2, u - 2, -l, u + 6, 1, u, 5);
              poly(c, '#ffffff66', u - 6, 2, u - 2, -l, u, 4);
            }
            c.restore();
          }
        }
      }
      for (const p of trees.sort((a, b) => a.y - b.y)) {
        c.save();
        c.translate(p.x, p.y);
        const size = z * (1.15 + 0.35 * Math.sin(p.seed));
        c.scale(size, size);
        c.fillStyle = '#15392766';
        c.beginPath();
        c.ellipse(3, 2, 9, 4, 0, 0, Math.PI * 2);
        c.fill();
        if (Math.sin(p.seed * 3) > 0.45) palm(c);
        else {
          poly(c, '#804732', -3, 1, -1, -18, 2, -18, 3, 1);
          for (const [x, y, r, color] of [
            [0, -14, 10, '#124f42'],
            [-5, -18, 7, '#226743'],
            [5, -18, 8, '#287548'],
            [0, -23, 7, '#419546'],
          ] as const) {
            c.fillStyle = color;
            c.beginPath();
            c.ellipse(x, y, r, r * 0.79, 0, 0, Math.PI * 2);
            c.fill();
          }
        }
        c.restore();
      }
    }
    c.drawImage(layer.canvas, 0, 0);
  }
  const cone = map.volcano && project(map.volcano.x, map.volcano.y);
  const scale = map.volcano ? coneScale(map.volcano.radius, z) : 0;
  const visible = cone && cone.sx > -380 * scale && cone.sx < w + 380 * scale &&
    cone.sy > -190 * scale && cone.sy < h + 565 * scale;
  if (visible) drawCone(c, cone.sx, cone.sy, scale, settings.noFlashes || settings.showAmbientAnimations === false ? 0 : t, settings.showParticlesAndSmoke === false || reduced ? 0 : settings.fewerParticles ? 4 : 16);
  const behindCone = (x: number, y: number) => visible && y < cone.sy &&
    Math.abs(x - cone.sx) < 380 * scale && hitsCone(x - cone.sx, y - cone.sy, scale);
  if (z < OVERVIEW_ZOOM) {
    c.save();
    c.font = 'bold 13px sans-serif';
    c.fillStyle = '#e2f6ff';
    c.textAlign = 'center';
    const home = project(s.width / 2, s.height / 2);
    const island = project(map.x + map.center, map.center);
    c.fillText(language === 'sv' ? 'HUVUDÖN' : 'MAINLAND', home.sx, home.sy - 16 * z * s.height - 12);
    c.fillText('TROPICA', island.sx, island.sy - 16 * z * map.height - 12);
    c.restore();
  }
  if (planning)
    for (let y = 0; y < s.height; y++) {
      const x = map.east[y];
      if (x < 0) continue;
      const { sx, sy } = project(x, y, getEffectiveTileElevation(s, x, y));
      c.fillStyle = '#f9c760';
      c.fillRect(sx - 2, sy - 2, 4, 4);
    }
  for (const b of m?.buildings || []) {
    const { sx, sy } = project(b.x, b.y, b.tropical ? 3 : getEffectiveTileElevation(s, b.x, b.y));
    if (sx < -80 || sx > w + 80 || sy < -60 || sy > h + 100) continue;
    if (b.tropical && behindCone(sx, sy)) continue;
    if (!showDetails) {
      const size = Math.max(2, 32 * z);
      c.fillStyle = isTrack(b) ? '#535866' : '#ffc069';
      c.fillRect(sx - size / 2, sy - size / 4, size, Math.max(2, size / 2));
      continue;
    }
    c.save();
    c.translate(sx, sy);
    c.scale(z, z);
    const def = sites[b.kind],
      port = b.kind === 'Harbor' || b.kind === 'Shipyard',
      roof = b.output
        ? ITEMS[b.output].color
        : def.beds
          ? '#cd6941'
          : def.mw < 0
            ? '#dca03a'
            : '#5ca4b4';
    if (isTrack(b)) {
      const neighbors = m!.buildings.filter(
        (n) =>
          Math.abs(n.x - b.x) + Math.abs(n.y - b.y) === 1 &&
          (isStation(n) || isTrack(n) || n.kind === 'Harbor'),
      );
      box(c, 0, 0, 0.95, 0.95, 1, '#78755e');
      for (const n of neighbors) {
        const end = project(n.x, n.y);
        for (const side of [-3, 3]) {
          c.strokeStyle = '#303131';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(0, side);
          c.lineTo((end.sx - sx) / z / 2, side + (end.sy - sy) / z / 2);
          c.stroke();
        }
      }
      c.restore();
      continue;
    }
    box(c, 0, 0, 0.98, 0.98, 4, '#89969a');
    if (settings.showBuildingDetails === false) {
      box(c, 0, -4, 0.72, 0.72, 13, roof);
    } else if (port) {
      box(c, -8, -6, 0.43, 0.65, 12, '#517693');
      for (let i = 0; i < b.level; i++)
        box(c, 5 + i * 3, 2 - i * 2, 0.24, 0.1, 6, i % 2 ? '#ba623d' : '#539296');
      crane(c, 5, -4, machineryTime);
      if (b.level > 2) crane(c, -10, -10, machineryTime + 2);
    } else {
      const high = def.beds ? 10 + def.beds / 10 : 13;
      box(c, 0, -4, 0.64, 0.65, high, '#b3b8ad');
      box(c, 0, -4 - high, 0.7, 0.7, 3, roof);
      if (def.beds) {
        for (let i = 0; i < high - 4; i += 6)
          for (let j = 0; j < 3; j++) {
            c.fillStyle = '#ffdc96';
            c.fillRect(-17 + j * 5, -high + i + j * 2, 3, 3);
          }
      } else if (/Miner|Drill|Excavator/.test(b.kind)) crane(c, 0, -19, machineryTime);
      else drawIsoCylinder(c, 9, -14, 5, 3, 16, 1, '#596a72', roof, 3);
    }
    if (b.paused || b.status.startsWith('Need')) {
      c.fillStyle = '#ffba48';
      c.font = 'bold 16px sans-serif';
      c.fillText('!', -3, -43);
    }
    c.restore();
  }
  for (const station of m?.buildings || []) {
    if (!station.shuttle) continue;
    for (const offset of [0.55, 0]) {
      const p = railPosition(station.shuttle, offset),
        { sx, sy } = project(p.x, p.y);
      if (behindCone(sx, sy)) continue;
      c.save();
      c.translate(sx, sy);
      c.scale(z, z);
      box(c, 0, 0, 0.36, 0.33, 6, offset ? '#a56b43' : '#eda632');
      if (!offset) box(c, 0, -6, 0.2, 0.2, 6, '#485d62');
      c.restore();
    }
  }
  for (const v of m?.ships || []) {
    const p = position(s, v),
      { sx, sy } = project(p.x, p.y),
      k = Math.max(0.32, z) * (0.8 + v.size * 0.37);
    c.save();
    c.translate(sx, sy + Math.sin(t * 2) * z);
    c.scale(k, k);
    const next = position(s, { ...v, time: Math.max(0, v.time - 0.1) }),
      q = project(next.x, next.y);
    if (q.sx < sx) c.scale(-1, 1);
    if (q.sy < sy) c.transform(1, -0.8, 0, 1, 0, 0);
    if (v.phase === 'sailing') poly(c, '#b9f4f586', -20, -9, -64, -16, -34, -12, -56, -32);
    poly(c, '#973f29', -31, -12, 16, 10, 35, 6, 24, 16, 12, 17, -28, -2);
    poly(c, '#263948', -33, -15, 14, 7, 36, 3, 29, 12, 13, 14, -30, -7);
    poly(c, '#bac3b9', -33, -15, -16, -21, 31, -1, 36, 3, 14, 8);
    box(c, -16, -12, 0.27, 0.25, 11, '#ebefe3');
    box(c, -16, -23, 0.22, 0.21, 4, '#395e73');
    for (let i = 0; i < 2 + v.size * 2; i++)
      box(
        c,
        -5 + i * 5,
        -9 + i * 2.35,
        0.17,
        0.24,
        7 + v.size * 2,
        ['#d5653c', '#e3ad42', '#3a869c'][i % 3],
      );
    if (v.size === 1) crane(c, 12, -4, t);
    c.restore();
  }
}
