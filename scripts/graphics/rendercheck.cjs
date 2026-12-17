const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  p.on('console', (m) => {
    if (m.type() !== 'debug') console.log(m.text());
  });
  p.on('pageerror', (err) => console.error(err.message));
  await p.route('http://127.0.0.1:5173/', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
  );
  await p.goto('http://127.0.0.1:5173/');
  await p.evaluate(require('./scene.cjs'), 'plant');
  await p.evaluate(async () => {
    const { s, input, cam, ctx } = window.game;
    const { BUILDINGS } = await import('/src/data/buildings.ts');
    const { ITEM_LIST } = await import('/src/data/items.ts');
    const { drawDetailedBuilding } = await import('/src/engine/buildingRenderer.ts');
    const { renderWorld } = await import('/src/engine/renderer.ts');
    const cv = document.createElement('canvas');
    cv.width = 500;
    cv.height = 500;
    const c = cv.getContext('2d');
    const ref = Object.values(s.buildings)[0],
      orig = JSON.stringify(s);
    function paint(time = 80) {
      ctx.save();
      renderWorld(ctx, s, cam, input, 1280, 720, time);
      ctx.restore();
    }
    const verify = (a, l) => {
      if (!a) throw Error(l);
      console.log('PASS', l);
    };
    paint();
    const snap = () => ctx.canvas.toDataURL();
    const frozen = snap();
    paint(90);
    verify(snap() === frozen, 'pause same simulation time');
    let i = 0;
    input.hoveredTile = { gx: 45, gy: 45 };
    for (let rotation = 0; rotation < 4; rotation++) {
      cam.rotation = rotation;
      input.buildRotation = rotation;
      for (const d of Object.values(BUILDINGS)) {
        input.activeBuildDefId = d.id;
        for (const level of [1, 5]) {
          const b = { ...ref, defId: d.id, level, status: level === 1 ? 'running' : 'missing_input' };
          const top = drawDetailedBuilding(c, 250, 250, 1, b, false, 3, rotation);
          if (!Number.isFinite(top)) throw Error(d.id);
          i++;
        }
        paint();
      }
    }
    console.log('PASS', Object.keys(BUILDINGS).length, 'types', i, 'draws and', i / 2, 'ghosts');
    input.hoveredTile = input.activeBuildDefId = null;
    cam.rotation = 0;
    for (const q of ['ultra_low', 'performance', 'balanced', 'high', 'ultra']) {
      input.graphicsQuality = q;
      for (const o of ['none', 'power', 'water', 'logistics', 'underground', 'pollution']) {
        input.overlayMode = o;
        paint();
      }
    }
    verify(orig === JSON.stringify(s), 'unchanged simulation after presets and overlays');
    input.overlayMode = 'none';
    input.reducedMotion = true;
    input.noFlashes = true;
    paint();
    const still = snap();
    s.simTimeSec += 0.48;
    paint(91);
    verify(still === snap(), 'reduced motion on stationary production fixture');
    input.reducedMotion = false;
    paint();
    const awake = snap();
    s.simTimeSec += 0.06;
    paint();
    verify(awake !== snap(), 'motion when time advances');
    let belt = Object.values(s.buildings).find(
      (b) => BUILDINGS[b.defId].isBelt && b.x === 50 && Math.abs(b.y - 48) < 4
    );
    if (!belt)
      belt = Object.values(s.buildings)
        .filter((b) => BUILDINGS[b.defId].isBelt)
        .sort(
          (a, b) => Math.abs(a.x - 48) + Math.abs(a.y - 48) - (Math.abs(b.x - 48) + Math.abs(b.y - 48))
        )[0];
    for (const item of ITEM_LIST) {
      belt.beltItems[0].itemId = item.id;
      paint();
    }
    console.log('PASS cargo', ITEM_LIST.length);
  });
  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
