import { connectsToStation } from './railway';
import { adjacent, nearestCell } from './siteArea';
import type { Facility, Point } from './maritime';
import type { Stock } from '../data/maritime';
export interface Shuttle {
  path: Point[];
  distance: number;
  cargo: Stock;
}
export const isTrack = (b: Facility) => b.kind === 'railway';
export const isStation = (b: Facility) => b.kind === 'train_station';
export function stationLink(station: Facility, track: Point) {
  if (!station.area || station.area.w === 1) return true;
  return connectsToStation({x:station.x, y:station.y, rotation:station.rotation ?? 0}, track.x, track.y);
}
// Shortest four-connected path to a harbor. Keep a snapshot while the train
// travels, so the return leg and a mid-trip save follow exactly the same track.
function pathToPort(station: Facility, buildings: Facility[]) {
  const next = buildings.filter((b) => isTrack(b) || b.kind === 'Harbor');
  const paths = [[station]],
    seen = new Set([station.id]);
  for (const path of paths) {
    for (const b of next) {
      if (path.length === 1 && (b.kind === 'Harbor' || !stationLink(station, b))) continue;
      if (seen.has(b.id) || !adjacent(path.at(-1)!, b)) continue;
      seen.add(b.id);
      const route = [...path, b];
      if (b.kind === 'Harbor' && route.length >= 3) {
        return [nearestCell(station, route[1]), ...path.slice(1).map(({x,y}) => ({x,y})),
          nearestCell(b, path.at(-1)!)];
      }
      if (isTrack(b)) paths.push(route);
    }
  }
  return [];
}
export function railSource(b: Facility, stations: Facility[]) {
  return stations.find((a) => !a.shuttle && adjacent(a, b));
}
export function dispatch(station: Facility, local: Facility[], cargo: Stock) {
  const path = pathToPort(station, local);
  if (!path.length) {
    station.status = 'Connect track to harbor';
    return false;
  }
  station.shuttle = { path, cargo, distance: 0 };
  return true;
}
export function railPosition(v: Shuttle, offset = 0) {
  const end = v.path.length - 1,
    d = Math.max(0, v.distance - offset),
    pos = Math.max(0, Math.min(d, 2 * end - d));
  const a = v.path[Math.floor(pos)],
    b = v.path[Math.ceil(pos)],
    p = pos % 1;
  return { x: a.x + p * (b.x - a.x), y: a.y + p * (b.y - a.y) };
}
export function advanceRail(station: Facility, dt: number, stock: Stock) {
  const v = station.shuttle;
  if (!v) return;
  v.distance += dt * 1.5;
  const end = v.path.length - 1;
  station.status = 'Hauling to port';
  if (v.distance >= end) {
    for (const id of Object.keys(v.cargo) as (keyof Stock)[])
      stock[id] = (stock[id] || 0) + v.cargo[id]!;
    v.cargo = {};
    station.status = 'Returning';
  }
  if (v.distance >= 2 * end) {
    delete station.shuttle;
    station.status = 'Ready';
  }
}
