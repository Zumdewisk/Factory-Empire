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
