import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeAds, adsReady, requestReward, showingRewardAd } from '../src/rewardAd';

test('reward ads use the authorized publisher and pay only for completed views', () => {
  const account = readFileSync('index.html', 'utf8').match(/google-adsense-account" content="ca-(pub-\d+)"/)![1];
  assert.equal(readFileSync('public/ads.txt', 'utf8').trim(), 'google.com, ' + account + ', DIRECT, f08c47fec0942fa0');
  const scripts: HTMLScriptElement[] = [];
  const origin = 'https://factory-empire.cloud.run';
  const queue: any[] = [];
  Object.assign(globalThis, {
    document: {
      querySelector: () => ({content: 'ca-' + account}),
      createElement: () => ({dataset: {}}),
      head: {appendChild: (s: HTMLScriptElement) => scripts.push(s)},
    },
    location: {origin},
    window: Object.assign(new EventTarget(), {adsbygoogle: queue}),
  });
  initializeAds(true, true);
  assert.ok(scripts[0].src.endsWith('client=ca-' + account));
  assert.equal(scripts[0].dataset.adbreakTest, undefined);
  assert.equal(adsReady(), false);
  queue.shift().onReady();
  assert.equal(adsReady(), true);

  const results: string[] = [], muted: boolean[] = [];
  let count = 0, current = true;
  const request = () => requestReward('cash', () => current, value => muted.push(value),
    () => count++, result => results.push(result));
  for (const outcome of ['no-fill', 'skipped', 'changed-save', 'earned']) {
    request();
    const ad = queue.shift();
    assert.equal(ad.type, 'reward');
    if (outcome !== 'no-fill') {
      ad.beforeReward(() => ad.beforeAd());
      assert.equal(showingRewardAd, true);
      current = outcome !== 'changed-save';
      if (outcome === 'skipped') ad.adDismissed();
      ad.adViewed();
      ad.adViewed();
      ad.afterAd();
      current = true;
    }
    ad.adBreakDone();
    ad.adViewed();
    assert.equal(showingRewardAd, false);
  }
  assert.deepEqual(results, ['unavailable', 'skipped', 'unavailable', 'earned']);
  assert.deepEqual(muted, [true, false, true, false, true, false]);
  assert.equal(count, 1);

  Object.assign(globalThis, {window: new EventTarget(), location: {origin: 'http://localhost:3000'}});
  initializeAds(true, true);
  assert.equal(scripts[1].dataset.adbreakTest, 'on');
});
