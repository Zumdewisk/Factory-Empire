const { chromium } = require('playwright'),
  fs = require('fs'),
  scene = require('./scene.cjs');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  const folder = process.argv[2] || 'work/benchmark';
  fs.mkdirSync(folder, { recursive: true });
  console.log(browser.version());
  await p.route('http://127.0.0.1:5173/', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
  );
  await p.goto('http://127.0.0.1:5173/');
  for (let kind of ['valley', 'plant', 'levels', 'stress']) {
    let num = await p.evaluate(scene, kind);
    await p.screenshot({ path: folder + '/' + kind + '.png' });
    if (kind === 'levels' || process.argv[3] === 'shots') continue;
    let stats = await p.evaluate(async () => {
      const result = [];
      for (let run = 0; run < 3; run++) {
        const dt = [],
          cpu = [];
        let last;
        for (let i = 0; i < 86; i++) {
          const now = await new Promise((r) => requestAnimationFrame(r));
          const t = performance.now();
          window.draw(now / 1000);
          const elapsed = performance.now() - t;
          if (i >= 14) {
            dt.push(now - last);
            cpu.push(elapsed);
          }
          last = now;
        }
        const avg = (a) => a.reduce((x, y) => x + y) / a.length;
        const p95 = (a) => a.sort((x, y) => x - y)[Math.floor(0.95 * a.length)];
        result.push({ fps: 1000 / avg(dt), frame95: p95(dt), avgCPU: avg(cpu), cpu95: p95(cpu) });
      }
      return result;
    });
    console.log(kind, num, stats);
    fs.writeFileSync(folder + '/' + kind + '.json', JSON.stringify(stats));
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
