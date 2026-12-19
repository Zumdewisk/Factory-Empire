import type { CameraState } from '../types/game';

export const MIN_ZOOM = 0.0075;

interface Target {
  zoom: number;
  x?: number;
  y?: number;
  anchorX: number;
  anchorY: number;
}
const goals = new WeakMap<CameraState, Target>();

export function stopCamera(camera: CameraState) {
  goals.delete(camera);
}

// Pointer offset is measured in CSS pixels from the viewport centre.
export function zoomCamera(camera: CameraState, factor: number, dx = 0, dy = 0) {
  const x = dx / 64 + dy / 32,
    y = dy / 32 - dx / 64;
  const r = camera.rotation;
  const zoom = Math.min(2.2, Math.max(MIN_ZOOM, (goals.get(camera)?.zoom ?? camera.zoom) * factor));
  goals.set(camera, { zoom, anchorX: [x, y, -x, -y][r], anchorY: [y, -x, -y, x][r] });
}

export function focusCamera(camera: CameraState, x: number, y: number) {
  goals.set(camera, { x, y, zoom: Math.max(camera.zoom, 1.35), anchorX: 0, anchorY: 0 });
}

export function advanceCamera(
  camera: CameraState,
  dt: number,
  width: number,
  height: number,
  reduced = false
) {
  const target = goals.get(camera);
  if (!target) return false;
  const a = reduced ? 1 : 1 - Math.exp(-dt * 15);
  const approach = (v: number, to: number) => (reduced || Math.abs(v - to) < 0.001 ? to : v + (to - v) * a);
  const oldZoom = camera.zoom;
  camera.zoom = approach(oldZoom, target.zoom);
  const shift = 1 / oldZoom - 1 / camera.zoom;
  const tx = target.x === undefined ? undefined : Math.min(width - 1, Math.max(0, target.x));
  const ty = target.y === undefined ? undefined : Math.min(height - 1, Math.max(0, target.y));
  camera.x =
    tx === undefined
      ? Math.min(width - 1, Math.max(0, camera.x + shift * target.anchorX))
      : approach(camera.x, tx);
  camera.y =
    ty === undefined
      ? Math.min(height - 1, Math.max(0, camera.y + shift * target.anchorY))
      : approach(camera.y, ty);
  if (
    camera.zoom === target.zoom &&
    (tx === undefined || camera.x === tx) &&
    (ty === undefined || camera.y === ty)
  )
    stopCamera(camera);
  return true;
}
