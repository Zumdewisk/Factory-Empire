import { BUILDINGS } from '../data/buildings';
import { sites } from '../data/maritime';
import type { Facility, Point } from './maritime';

export type SiteArea = Point & { w: number; h: number };

export function islandRail(kind: string) {
  return kind === 'railway' || kind === 'train_station';
}

export function siteDefinition(kind: string) {
  if (!islandRail(kind)) return sites[kind];
  const def = BUILDINGS[kind];
  return {
    width: def.width, height: def.height, price: def.cost, tech: def.techRequired!,
    workers: def.workersRequired, mw: def.powerDemandMW, beds: 0, bill: {},
    where: 'tropic' as const,
  };
}

// A coastal anchor remains on the channel for ship paths even when the
// footprint extends inland. A legacy site without an area owns just its anchor.
export function areaOf(b: Pick<Facility, 'x' | 'y' | 'area'>): SiteArea {
  return b.area ?? { x: b.x, y: b.y, w: 1, h: 1 };
}

export function contains(a: SiteArea, x: number, y: number) {
  return x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;
}

export function overlaps(a: SiteArea, b: SiteArea) {
  return a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;
}

export function* cells(a: SiteArea) {
  for (let y = a.y; y < a.y + a.h; y++)
    for (let x = a.x; x < a.x + a.w; x++) yield { x, y };
}

export function nearestCell(b: Facility, p: Point) {
  const a = areaOf(b);
  return {
    x: Math.max(a.x, Math.min(p.x, a.x + a.w - 1)),
    y: Math.max(a.y, Math.min(p.y, a.y + a.h - 1)),
  };
}

export function distanceSquared(r: SiteArea, s: SiteArea) {
  const dx = Math.max(0, r.x-s.x-s.w+1, s.x-r.x-r.w+1);
  const dy = Math.max(0, r.y-s.y-s.h+1, s.y-r.y-r.h+1);
  return dx * dx + dy * dy;
}

export function adjacent(a: Facility, b: Facility) {
  return distanceSquared(areaOf(a), areaOf(b)) === 1;
}

export function busyRail(b: Facility, buildings: Facility[]) {
  return buildings.some(t => t.shuttle?.path.some(p => contains(areaOf(b),p.x,p.y)));
}
