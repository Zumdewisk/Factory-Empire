type Reward = 'cash' | 'research';
type AdWindow = Window & { adsbygoogle?: { push: (placement: object) => unknown } };
let pending = false;
export let showingRewardAd = false;

export function requestReward(
  choice: Reward, current: () => boolean, mute: (active: boolean) => void,
  grant: () => void, finish: (result: 'earned' | 'skipped' | 'unavailable') => void
) {
  const queue = (window as AdWindow).adsbygoogle;
  if (pending || !queue) return finish('unavailable');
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
  const timer = setTimeout(done, 12000);
  try {
    queue.push({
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
