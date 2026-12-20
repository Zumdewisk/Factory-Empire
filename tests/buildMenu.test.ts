import { readFileSync } from 'node:fs';
import { maritimeFrame, maritimeModelUrl } from '../src/engine/maritimeModels';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MaritimeCards } from '../src/components/BuildDock';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menuBuildings, menuSites, unlockEra } from '../src/data/buildMenu';
import { BUILDINGS, BUILDING_LIST } from '../src/data/buildings';
import { sites } from '../src/data/maritime';
import { TECH_MAP } from '../src/data/technologies';

test('build categories follow research eras and preserve the original order within each era', () => {
  assert.equal(unlockEra(BUILDINGS.distribution_center), 2);
  assert.equal(unlockEra(BUILDINGS.liquid_storage_tank), 5);
  for (const category of new Set(BUILDING_LIST.map(b => b.category))) {
    const original = BUILDING_LIST.filter(b => b.category === category);
    const sorted = menuBuildings.filter(b => b.category === category);
    assert.deepEqual(sorted.map(unlockEra), original.map(unlockEra).sort((a, b) => a - b));
    for (const era of new Set(original.map(unlockEra))) {
      assert.deepEqual(sorted.filter(b => unlockEra(b) === era), original.filter(b => unlockEra(b) === era));
    }
  }
});

test('maritime construction lists every site from era 9 through 12 in numeric order', () => {
  assert.deepEqual(menuSites.map(([name]) => name).sort(), Object.keys(sites).sort());
  const eras = menuSites.map(([, site]) => TECH_MAP[site.tech].era);
  assert.deepEqual(eras, [...eras].sort((a, b) => a - b));
  assert.deepEqual([...new Set(eras)], [9, 10, 11, 12]);
});

test('maritime cards stay visible and disabled until their research is complete', () => {
  for (const unlockedTechs of [[], ['maritime'], Object.keys(TECH_MAP)]) {
    const html = renderToStaticMarkup(createElement(MaritimeCards, {
      query: '', unlockedTechs, openSea: () => {},
    }));
    const cards = html.match(/<button.*?<\/button>/gs) ?? [];
    assert.equal(cards.length, menuSites.length);
    menuSites.forEach(([kind, site], index) => {
      const card = cards[index];
      assert.ok(card.includes(maritimeModelUrl(kind)), kind);
      assert.ok(card.includes(kind.replaceAll("'", '&#x27;')), kind);
      assert.ok(card.includes('ERA ' + TECH_MAP[site.tech].era));
      assert.equal(card.startsWith('<button disabled'), !unlockedTechs.includes(site.tech));
    });
  }
});

test('each maritime site has a distinct model and every animation frame is available', () => {
  const urls = new Set<string>();
  for (const [kind] of menuSites) {
    const base = maritimeModelUrl(kind);
    assert.ok(!urls.has(base), kind);
    urls.add(base);
    const frames = [0, Math.PI/6, Math.PI/3, Math.PI/2].map(t => maritimeFrame(kind, t));
    for (const frame of new Set(frames)) {
      const file = readFileSync(new URL('../public' + maritimeModelUrl(kind, frame), import.meta.url));
      assert.equal(file.toString('ascii', 1, 4), 'PNG');
      assert.equal(file.readUInt32BE(16), sites[kind].width * 96);
      assert.equal(file.readUInt32BE(20), sites[kind].width * 96);
      assert.equal(file[25], 6, 'expected RGBA');
    }
  }
});
