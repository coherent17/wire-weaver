// Ads, native app only (the website/PWA shows none). Gentle by design:
//  - rewarded video: only when the player asks for it (more hints)
//  - full-screen ad: after a finished level (never mid-play, never in Rush), rarely, and never in the first levels
// Uses the AdMob Capacitor plugin through Capacitor.registerPlugin, so no bundler is needed.
const Ads = (function () {
  const cfg = window.ADS_CONFIG || {}, cap = window.Capacitor;
  const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  let admob = null, ready = false, lastInter = 0, finished = 0;
  const ids = () => ((cap.getPlatform && cap.getPlatform()) === 'ios' ? cfg.ios : cfg.android) || {};
  const prep = kind => { if (!ready) return; const f = kind === 'rewarded' ? 'prepareRewardVideoAd' : 'prepareInterstitial'; admob[f]({ adId: ids()[kind], isTesting: !!cfg.test }).catch(() => {}); };

  async function init() {
    if (!isNative || ready) return;
    try {
      admob = cap.registerPlugin('AdMob');
      try { const info = await admob.requestConsentInfo({}); if (info && info.status === 'REQUIRED') await admob.showConsentForm(); } catch (e) {}   // EU/UK consent form when needed
      await admob.initialize({ initializeForTesting: !!cfg.test });
      ready = true; prep('rewarded'); prep('interstitial');
    } catch (e) { admob = null; ready = false; }
  }
  const canReward = () => ready;

  // cb(true) only when the player actually earned the reward
  async function rewarded(cb) {
    if (!ready) return cb(false);
    let got = false, finishedCb = false; const subs = [];
    const done = ok => { if (finishedCb) return; finishedCb = true; subs.forEach(s => s && s.remove && s.remove()); prep('rewarded'); cb(ok); };
    try {
      subs.push(await admob.addListener('onRewardedVideoAdReward', () => { got = true; }));
      subs.push(await admob.addListener('onRewardedVideoAdDismissed', () => done(got)));
      subs.push(await admob.addListener('onRewardedVideoAdFailedToShow', () => done(false)));
      await admob.showRewardVideoAd();
    } catch (e) { done(false); }
  }

  // call when a level was finished and the player taps "Next"; resolves when it is OK to continue
  async function interstitial(level, noAds) {
    finished++;
    if (!ready || noAds || level < (cfg.minLevelForInterstitial || 8) || finished % (cfg.everyNthLevel || 4) !== 0 || Date.now() - lastInter < (cfg.minGapMs || 180000)) return;
    try { await admob.showInterstitial(); lastInter = Date.now(); } catch (e) {}
    prep('interstitial');
  }
  return { init, canReward, rewarded, interstitial, isNative };
})();
