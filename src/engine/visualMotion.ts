import type { BuildingInstance } from '../types/game';
import { detail, ellipse, palette } from './artDirection';
import { getRenderEffectsConfig } from './stateCache';

// Never serialize presentation state. The simulation owns quantities, recipe
// progress and speed. Only transitions between two observed samples are eased.
type Motion = {
  at: number;
  level: number;
  total: number;
  built: boolean;
  recipe: string | null;
  phase: number;
  target: number;
  start: number;
  tick: number;
  upgrade: number;
  produced: number;
  machineTime: number;
};
const observed = new WeakMap<BuildingInstance, Motion>();

export function sampleMotion(b: BuildingInstance, sim: number, now: number) {
  let m = observed.get(b);
  const built = b.constructionProgress >= 1;
  if (!m || sim < m.at || m.recipe !== b.recipeId || sim - m.at > 1 || b.level < m.level) {
    m = {
      at: sim,
      level: b.level,
      total: b.producedTotal,
      built,
      recipe: b.recipeId,
      phase: b.craftProgress,
      target: b.craftProgress,
      start: b.craftProgress,
      tick: sim,
      upgrade: -Infinity,
      produced: -Infinity,
      machineTime: sim,
    };
    observed.set(b, m);
  }
  if (b.level > m.level || (!m.built && built)) m.upgrade = now;
  if (b.producedTotal > m.total) m.produced = sim;
  if (b.status === 'running') {
    if (b.craftProgress !== m.target) {
      m.start = m.phase;
      // Consecutive samples can span an entire tick at 8x. Include the
      // elapsed frame so a changing target never stalls the work cycle.
      m.tick = m.at;
      m.target = b.craftProgress;
    }
    const blend = Math.min(1, (sim - m.tick) / 0.2);
    const distance = (m.target - m.start + 1) % 1;
    const phase = blend === 1 ? m.target : (m.start + distance * blend) % 1;
    const delta = phase - m.phase;
    m.machineTime += b.recipeId ? (delta < -1e-8 ? 1 + delta : Math.max(0, delta)) * 4 : sim - m.at;
    m.phase = phase;
  } else {
    m.start = m.phase = m.target = b.craftProgress;
  }
  m.at = sim;
  m.built = built;
  m.total = b.producedTotal;
  m.level = b.level;
  return m;
}

export function markConstruction(b: BuildingInstance, sim: number, now: number) {
  sampleMotion(b, sim, now).upgrade = now;
}

export function sparks(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  z: number,
  life: number,
  dust: boolean
) {
  const fx = getRenderEffectsConfig();
  if (life < 0 || life >= 1 || fx.reducedMotion) return;
  c.save();
  c.translate(x, y);
  c.scale(z, z);
  if (dust && !fx.noFlashes) {
    c.globalAlpha *= 0.65 * (1 - life);
    c.strokeStyle = palette.gold;
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, 0, 20 + life * 36, 10 + life * 18, 0, 0, Math.PI * 2);
    c.stroke();
  }
  if (fx.showParticlesAndSmoke) {
    const count = fx.fewerParticles ? 2 : detail[fx.quality].plumes * (dust ? 4 : 2);
    c.globalAlpha = Math.sin(life * Math.PI) * 0.74;
    for (let i = 0; i < count; i++) {
      const dx = Math.cos(i * 2.4),
        dy = Math.sin(i * 2.4);
      const u = dx * ((dust ? 30 : 0) + life * 18);
      const v = dy * (dust ? 14 : 4) - (22 + (i % 4) * 4) * life + 23 * life * life;
      if (dust) ellipse(c, '#f8e6c6a0', u, v, 3 + life * 5);
      if (!fx.noFlashes) ellipse(c, i % 2 ? palette.amber : palette.white, u, v - 3, 1.3);
    }
  }
  c.restore();
}
