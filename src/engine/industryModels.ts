// Cycles sprites from scripts/graphics/industry.py. Heights are measured from
// the plot centre in logical pixels per tile, for preview framing and labels.
const heights = new Map([
  ['stone_quarry', 40], ['water_pump', 33], ['advanced_mineral_extractor', 43],
  ['stone_cutter', 33], ['glass_factory', 49], ['brickworks', 47],
  ['textile_mill', 44], ['chemical_plant', 36], ['industrial_crusher', 39],
  ['chemical_refinery', 48], ['crystal_processor', 36],
]);
const moving = new Set(['stone_quarry', 'advanced_mineral_extractor', 'stone_cutter', 'crystal_processor']);
const images = new Map<string, HTMLImageElement>();

export function industryHeight(id: string, width: number) {
  return (heights.get(id) ?? 0) * width;
}

export function industryFrame(id: string, time: number) {
  return moving.has(id) ? Math.round(1.5 * (1 - Math.cos(time * 2.5))) : 0;
}

export function industryModelUrl(id: string, frame: number) {
  return '/industry/' + id.replaceAll('_', '-') + (frame ? '-' + frame : '') + '.png';
}

export function industryImage(id: string, frame = 0) {
  if (!heights.has(id) || typeof Image === 'undefined') return;
  const key = industryModelUrl(id, frame);
  let image = images.get(key);
  if (!image) {
    image = new Image();
    image.src = key;
    images.set(key, image);
  }
  return image;
}

export function drawIndustryModel(
  ctx: CanvasRenderingContext2D, id: string, x: number, y: number,
  width: number, zoom: number, time: number, selected: boolean
) {
  const base = industryImage(id);
  if (!base?.complete || !base.naturalWidth) return false;
  const frame = industryFrame(id, time);
  const target = frame ? industryImage(id, frame) : base;
  // Ten Blender units project to a 64×32 diamond. The camera spans 18
  // units and looks five units above the ground in the image plane.
  const scale = width * zoom * 32 * Math.SQRT2 / 10;
  ctx.save();
  if (selected) {
    ctx.shadowColor = '#ffd368';
    ctx.shadowBlur = 5 * zoom;
  }
  ctx.drawImage(target?.complete && target.naturalWidth ? target : base,
    x - 9 * scale, y - 14 * scale, 18 * scale, 18 * scale);
  ctx.restore();
  return true;
}
