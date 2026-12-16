type Reward = 'cash' | 'research';
type AdWindow = Window & {
  adsbygoogle?: { push: (placement: object) => unknown };
  adBreak?: (placement: object) => void;
  adConfig?: (config: object) => void;
};

let ready = false;
export let testAds = true;

export function initializeAds(muted: boolean, production: boolean) {
  const sdk = window as AdWindow;
  if (sdk.adConfig) {
    if (ready) sdk.adConfig({ sound: muted ? 'off' : 'on' });
    return;
  }
  const client = document.querySelector<HTMLMetaElement>('meta[name="google-adsense-account"]')?.content;
  if (!client) return;
  testAds = !production || location.origin !== 'https://factory-empire.cloud.run';
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  if (testAds) script.dataset.adbreakTest = 'on';
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + client;

  sdk.adsbygoogle ??= new Array<object>();
  sdk.adBreak = sdk.adConfig = options => { sdk.adsbygoogle!.push(options); };
  sdk.adConfig({
    preloadAdBreaks: 'on', sound: muted ? 'off' : 'on',
    onReady() {
      ready = true;
      window.dispatchEvent(new Event('factory-ads-ready'));
    },
  });
  document.head.appendChild(script);
}

export function adsReady() { return ready; }
export function subscribeToAds(refresh: () => void) {
  window.addEventListener('factory-ads-ready', refresh);
  return () => window.removeEventListener('factory-ads-ready', refresh);
}

let pending = false;
export let showingRewardAd = false;

export function requestReward(
  choice: Reward, current: () => boolean, mute: (active: boolean) => void,
  grant: () => void, finish: (result: 'earned' | 'skipped' | 'unavailable') => void
) {
  const { adBreak } = window as AdWindow;
  if (pending || !ready || !adBreak) return finish('unavailable');
  pending = true;
  let closed = false, started = false, offered = false, earned = false, skipped = false;
  function resume() {
    if (!closed && showingRewardAd) {
      showingRewardAd = false;
      mute(false);
    }
  }
  function done() {
    if (closed) return;
    clearTimeout(timer);
    resume();
    closed = true;
    pending = false;
    finish(earned ? 'earned' : skipped ? 'skipped' : 'unavailable');
  }
  let timer = setTimeout(done, 12000);
  try {
    adBreak({
      type: 'reward', name: 'dashboard-' + choice,
      beforeReward(show: () => void) {
        if (closed || offered) return;
        if (!current()) return done();
        offered = true;
        try { show(); } catch { done(); }
      },
      beforeAd() {
        if (closed || started || !offered) return;
        clearTimeout(timer);
        // Recover if the provider disappears before sending its close callback.
        timer = setTimeout(done, 180000);
        started = showingRewardAd = true;
        mute(true);
      },
      afterAd: resume,
      adDismissed() { if (!closed) skipped = true; },
      adViewed() {
        if (closed || !started || earned || skipped || !current()) return;
        earned = true;
        grant();
      },
      adBreakDone: done,
    });
  } catch { done(); }
}
