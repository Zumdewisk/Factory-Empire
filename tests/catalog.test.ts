import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_LIST } from '../src/data/buildings';
import { TECHNOLOGIES, TECH_MAP } from '../src/data/technologies';
import { processes, sites } from '../src/data/maritime';
import { machines, offshoreRecipes, recipeEra } from '../src/data/productionCatalog';
import { getBuildingName, getRecipeName, getItemName } from '../src/i18n/gameContent';
import { seaText } from '../src/i18n/seaText';

test('research shows exactly the buildings enabled by placement', () => {
  for (const tech of TECHNOLOGIES) {
    const enabled = BUILDING_LIST.filter(b => b.techRequired === tech.id).map(b => b.id);
    assert.deepEqual([...tech.unlocksBuildings].sort(), enabled.sort(),tech.id);
  }
});

test('both planning views expose the actual offshore recipes, technology and translated names', () => {
  assert.equal(new Set(offshoreRecipes.map(r => r.outputs[0].itemId)).size,19);
  for (const kind of Object.keys(sites)) assert.notEqual(getBuildingName(kind,'sv'),kind);
  for (const p of processes) {
    const r = offshoreRecipes.find(r => r.buildingId === p.site && r.outputs[0].itemId === p.item)!;
    assert.equal(r.durationSec,p.seconds);
    assert.equal(machines[r.buildingId].powerDemandMW,sites[p.site].mw);
    assert.equal(recipeEra(r),TECH_MAP[p.tech].era);
    assert.equal(getRecipeName(r.id,'sv'),getItemName(p.item,'sv'));
    assert.deepEqual(Object.fromEntries(r.inputs.map(i => [i.itemId,i.qty])),p.input);
  }
  assert.equal(seaText('Need 5 Steel Beam on Tropica','sv'),'Saknar 5 Stålbalk på Tropica');
});
