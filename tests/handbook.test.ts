import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { handbook, publicFiles } from '../scripts/handbook';
import { BUILDING_LIST } from '../src/data/buildings';
import { RECIPES } from '../src/data/recipes';

const files = publicFiles();
const origin = 'https://factory-empire.cloud.run';
const sitemap = files.get('sitemap.xml')!;
const pages = new Map<string, string>();
for (const lang of ['en', 'sv'] as const) {
  const { head, body } = handbook(lang, 'home');
  pages.set(lang === 'en' ? '/' : '/sv/', head + body);
}
for (const [file, html] of files) {
  if (file.endsWith('index.html')) pages.set('/' + file.replace('index.html', ''), html);
}

test('all public pages advertise the same 96px PNG favicon', () => {
  const png = readFileSync(new URL('../public/favicon.png', import.meta.url));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 96);
  assert.equal(png.readUInt32BE(20), 96);
  for (const [route, html] of pages) {
    assert.ok(html.includes('rel="icon" type="image/png" sizes="96x96" href="/favicon.png"'), route);
  }
});

test('every public page has a unique title, localized alternates and matching canonical URL', () => {
  const titles = new Set<string>();
  for (const [route, html] of pages) {
    assert.ok(sitemap.includes(`<loc>${origin + route}</loc>`));
    assert.ok(html.includes(`rel="canonical" href="${origin + route}"`));
    assert.equal(html.match(/<h1>/g)?.length, 1);
    const title = html.match(/<title>(.+?)<\/title>/)?.[1];
    assert.ok(title && !titles.has(title));
    titles.add(title);
    assert.doesNotMatch(html, /undefined|NaN/);
    const graph = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)![1]);
    assert.ok(graph['@graph'].some((obj: { url: string }) => obj.url === origin + route));
    const base = route.replace(/^\/sv\//, '/');
    for (const [language, target] of [
      ['en', base],
      ['sv', '/sv' + base],
    ]) {
      assert.ok(pages.has(target));
      assert.ok(html.includes(`hreflang="${language}" href="${origin + target}"`));
    }
  }
  assert.equal(sitemap.match(/<loc>/g)?.length, pages.size);
});

test('both catalogs cover all game buildings and link each recipe to its building', () => {
  for (const root of ['/', '/sv/']) {
    const buildings = pages.get(root + 'buildings/')!;
    const production = pages.get(root + 'production/')!;
    assert.equal(buildings.match(/<article /g)?.length, BUILDING_LIST.length);
    assert.equal(production.match(/<tr><td>/g)?.length, RECIPES.length);
    for (const recipe of RECIPES) {
      assert.ok(production.includes(`href="${root}buildings/#${recipe.buildingId}"`));
      assert.ok(buildings.includes(`id="${recipe.buildingId}"`));
    }
  }
});
