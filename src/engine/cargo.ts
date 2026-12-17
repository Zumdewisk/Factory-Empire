import type { ItemDef } from '../types/game';
import { ellipse, oreCluster, palette, polygon } from './artDirection';

// Draw once into the existing conveyor sprite cache. Shared item colours also
// distinguish derivatives in the late-game resource families.
export function drawCargo(c: CanvasRenderingContext2D, x: number, y: number, z: number, d: ItemDef) {
  const id = d.id;
  c.save();
  c.translate(x, y - 1.6 * z);
  c.scale(z, z);
  if (['iron_ore', 'copper_ore', 'stone', 'coal', 'clay'].includes(id)) {
    oreCluster(c, 0, 0, 0.37, d.color, id === 'copper_ore' ? '#ff8b38' : d.accentColor, id.length);
  } else if (id === 'steel' || id === 'planks') {
    const wood = id === 'planks';
    for (let i = 0; i < 3; i++) {
      const v = i * 2 - 2;
      polygon(c, wood ? '#8f572b' : '#425677', -7, v, -3, v + 2, 7, v - 2, 7, v, -3, v + 4, -7, v + 2);
      polygon(c, wood ? '#f7bf76' : '#dae5ed', -7, v, -3, v + 2, 7, v - 2, 3, v - 4);
    }
    polygon(c, '#2b374990', -4, -3, -2, -4, 3, 3, 1, 4);
  } else if (id === 'electronics' || d.shape === 'chip' || id.endsWith('circuit_board')) {
    polygon(c, palette.ink, -7, 0, 1, -5, 7, -2, 7, 1, -1, 6, -7, 3);
    polygon(c, id === 'electronics' ? '#0fbb89' : d.accentColor, -7, 0, 1, -5, 7, -2, -1, 3);
    c.fillStyle = palette.gold;
    for (let i = 0; i < 4; i++) c.fillRect(i * 2 - 3, 2 - i, 1, 1.6);
    c.fillStyle = palette.ink;
    c.fillRect(-2, -3, 4, 3);
  } else if (d.shape === 'gear' || id === 'tools') {
    for (let i = 0; i < 8; i++) {
      c.rotate(Math.PI / 4);
      c.fillStyle = d.accentColor;
      c.fillRect(-1, -6, 2, 3);
    }
    ellipse(c, d.color, 0, 0, 4.6);
    ellipse(c, palette.white, 0, 0, 2.4);
    ellipse(c, palette.ink, 0, 0, 1.5);
  } else if (d.shape === 'crate') {
    polygon(c, d.color, -5, -3, 5, -3, 5, 2, 0, 5, -5, 2);
    polygon(c, '#12182c70', 0, 0, 5, -3, 5, 2, 0, 5);
    polygon(c, d.accentColor, -5, -3, 0, -6, 5, -3, 0, 0);
    polygon(c, '#fff0c1bf', -3, -4, -1.5, -5, 3.5, -2, 3.5, 2.8, 2, 3.7, 2, -1);
  } else {
    c.restore();
    return false;
  }
  c.restore();
  return true;
}
